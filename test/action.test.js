import {test} from 'node:test'
import assert from 'node:assert/strict'
import {PerspectiveCamera,Scene} from 'three'
import {Combat,heightsRoster} from '../src/combat.js'
import {Flight} from '../src/flight.js'
import {Pilot} from '../src/pilot.js'
import {tick} from '../src/stage.js'
import {World} from '../src/world.js'
import {v} from '../src/math.js'

const step=1/120
function rig(spec=heightsRoster[0]){
  const world=new World(),events=[]
  const cam=new PerspectiveCamera(67,16/9,.06,900)
  const c=new Combat([{...spec,x:0,z:0,end:-60}])
  const f=new Flight(world,{flow:true,titans:true,gravity:1.6,motion:true},
    {event:key=>events.push(key)},cam,c)
  const refills={time:0,step(f,dt){this.time+=dt}}
  const advance=()=>tick(f,refills,step)
  return {c,f,cam,events,refills,advance}
}

function lock({c,cam,f},index=-1){
  const t=c.titans[0],mark=t.marks.at(index)
  const dir=mark.radius?v(0,0,1):t.body.back
  f.reset(mark.point.clone().addScaledVector(dir,35))
  f.pos.y-=1.05
  f.grounded=false
  f.basis()
  cam.position.copy(mark.point).addScaledVector(dir,40)
  cam.lookAt(mark.point)
  cam.updateMatrixWorld()
  assert.ok(c.attackMark(f)===mark)
  c.pressSlash(f)
  assert.ok(c.dash)
}

test('locked neck and joint attacks slow the world through contact, hold for 50 ms and accelerate back to normal',()=>{
  for(const boss of [false,true]){
    const r=rig(heightsRoster.at(boss?-1:0)),{c,events,f,refills,advance}=r
    lock(r,boss?0:-1)
    const rates=[]
    for(let n=0;c.dash&&n<240;n++){
      rates.push(c.timeScale)
      assert.equal(advance(),step*rates.at(-1))
    }
    assert.ok(rates.length>50&&rates.length<125)
    assert.ok(rates[0]<1&&rates.at(-1)<.23)
    assert.ok(c.slash?.boosted)
    assert.equal(f.gas,95)
    assert.equal(c.time,refills.time)
    const impact=c.time
    for(let i=0;i<6;i++)assert.equal(advance(),0)
    assert.equal(c.time,impact)
    assert.equal(c.timeScale,.22)
    for(let i=0;i<90;i++){
      const before=c.timeScale
      advance()
      assert.ok(c.timeScale>=before)
    }
    assert.equal(c.timeScale,1)
    assert.equal(c.time,refills.time)
    assert.equal(events.filter(k=>k==='strike').length,1)
  }
})

test('manual cuts, disabled bullet time, interrupted strikes and restarts run at full speed',()=>{
  const r=rig(),{c,f,advance}=r
  c.pressSlash(f)
  assert.ok(c.slash&&!c.dash)
  assert.equal(advance(),step)
  c.reset()
  f.settings.bulletTime=false
  lock(r)
  for(let i=0;i<60;i++){
    assert.equal(c.timeScale,1)
    advance()
  }
  assert.ok(c.slash.boosted)
  c.reset()
  f.settings.bulletTime=true
  lock(r)
  advance()
  f.world.add(0,-15,8,2,35)
  advance()
  assert.ok(!c.dash&&!c.slash)
  assert.equal(c.timeScale,1)
  f.world=new World()
  lock(r)
  assert.ok(c.timeScale<1)
  c.reset()
  assert.equal(c.timeScale,1)
})

function caught({c,f},bite=false){
  f.reset(v(0,bite?c.titans[0].height*.85:0,3))
  for(let i=0;i<200&&!c.defeated;i++)c.step(f,step)
  assert.ok(c.defeated&&!c.over)
  return c.capture
}

test('grabs rotate across restarts, freeze gameplay and play each impact exactly once',()=>{
  const r=rig(),{c,f,advance,refills,events}=r
  for(const kind of ['crush','throw','bite','crush']){
    const capture=caught(r)
    assert.equal(capture.kind,kind)
    const time=c.time,position=f.pos.clone()
    c.pressSlash(f)
    assert.equal(c.slash,null)
    for(let i=0;i<300;i++)assert.equal(advance(),0)
    assert.ok(c.over)
    assert.equal(c.time,time)
    assert.ok(f.pos.equals(position))
    assert.equal(refills.time,0)
    assert.deepEqual(events,['warning','grab',...(kind==='throw'?['fling']:[]),kind==='bite'?'snap':kind])
    events.length=0
    c.reset()
    assert.ok(!c.defeated&&!c.over&&!c.capture)
  }
})

test('capture camera follows the moving pilot on every rig and a restart interrupts the shot',()=>{
  const scene=new Scene(),pilot=new Pilot(scene)
  for(const spec of [...heightsRoster.slice(0,3),heightsRoster.at(-1)]){
    const r=rig(spec),{c,cam,advance,f}=r
    for(let i=0;i<4;i++){
      const shot=caught(r,i===3)
      const pivot=v(),point=v()
      if(i===3)assert.ok(shot.direct&&shot.kind==='bite')
      let travel=0
      for(let n=0;n<300&&!c.over;n++){
        advance()
        if(n%4)continue
        shot.pose(pilot)
        shot.frame(cam,pivot,true)
        scene.updateMatrixWorld()
        travel=Math.max(travel,shot.point.distanceTo(shot.start))
        pilot.pivot.getWorldPosition(point)
        assert.ok(point.distanceTo(shot.point)<1e-6)
        point.project(cam)
        assert.ok(Math.abs(point.x)<.9&&Math.abs(point.y)<.9&&point.z<1&&point.z>0)
        for(const root of [shot.t.body.root,pilot.root])root.traverse(node=>{
          assert.ok(node.matrixWorld.elements.every(Number.isFinite))
        })
      }
      assert.ok(travel>1)
      if(shot.kind==='throw')assert.ok(shot.point.distanceTo(shot.land)<1e-6)
      assert.equal(pilot.root.visible,shot.kind!=='bite')
      c.reset()
    }
    const interrupted=caught(r)
    advance()
    c.reset()
    f.reset()
    assert.equal(advance(),step)
    assert.equal(interrupted.age,step)
    assert.equal(c.capture,null)
  }
})
