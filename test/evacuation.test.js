import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Scene,PerspectiveCamera} from 'three'
import {v} from '../src/math.js'
import {buildCity} from '../src/city.js'
import {Combat,heightsRoster,patrols} from '../src/combat.js'
import {World,gate,LIMIT,spawn} from '../src/world.js'
import {Evacuation,CrowdView,crowdSize} from '../src/evacuation.js'
import {Instruments} from '../src/view.js'
import {shapes,giantSurfaces} from '../src/anatomy.js'
import {TitanView,strideLength} from '../src/titans.js'

for(const heights of [true,false])test('all routes clear the district and pass through the north gate, heights='+heights,()=>{
  const world=new World(),evac=new Evacuation()
  buildCity(null,world,heights)
  const north=v(0,0,-1)
  for(const x of [0,-gate.halfWidth+.5,gate.halfWidth-.5]){
    assert.equal(world.cast(v(x,1,-LIMIT+5),north,24),24)
  }
  assert.ok(world.cast(v(gate.halfWidth+.5,1,-LIMIT+5),north,24)<6)
  assert.ok(world.cast(v(0,21,-LIMIT+5),north,24)<6)
  assert.ok(world.cast(v(0,1,-LIMIT-4),v(0,1,0),24)<18)
  const through=new Set()
  for(let i=0;i<900;i++){
    evac.step(.16)
    for(const r of evac.people){
      if(r.wait)continue
      assert.equal(world.floor(r.pos),0)
      if(r.pos.z<=gate.exit){
        assert.ok(Math.abs(r.pos.x)<gate.halfWidth)
        through.add(r)
      }
    }
  }
  assert.equal(through.size,crowdSize)
  assert.ok(evac.escaped>=crowdSize)
})

test('live patrols attack passing runners, reset cleanly and freeze in free flight',()=>{
  const world=new World(),evac=new Evacuation(),c=new Combat(heightsRoster,evac)
  buildCity(null,world,true)
  const f={settings:{titans:true},world,hooks:[],velocity:v(),rigPosition:out=>out.copy(spawn)}
  const start=evac.people.map(r=>r.pos.clone())
  let close=false,scatter=false
  for(let i=0;i<6*120;i++){
    c.step(f,1/120)
    const t=c.titans[0],a=t.attack
    if(a?.type==='sweep'&&Math.abs(a.age-a.windup)<1/120){
      const hand=t.body.limbs.find(l=>l.s===t.hand)
      close=hand.fingers.getWorldPosition(v()).distanceTo(a.aim)<.25
    }
    scatter||=evac.people.some(r=>Math.abs(r.dodge)>.2)
  }
  assert.ok(close&&scatter&&evac.hit>0)
  assert.equal(c.capture,null)
  assert.equal(c.defeated,false)
  c.reset()
  assert.equal(evac.hit,0)
  assert.equal(evac.escaped,0)
  f.settings.titans=false
  c.step(f,.5)
  assert.deepEqual(evac.people.map(r=>r.pos),start)
})

test('sweeps respect cover, the nearby pilot, cut elbows, evasion and death',()=>{
  const evac=new Evacuation(),world=new World()
  const [t,boss]=new Combat([patrols[0],heightsRoster.at(-1)]).titans
  const runner=evac.people[0],pilot=v(0,1,45)
  evac.people=[runner]
  runner.pace=5
  runner.direction=v(0,0,-1)
  t.pos.set(0,0,0)
  runner.pos.set(1,0,7)
  t.chasing=true
  evac.consider(t,world,v(0,5,6))
  assert.equal(t.attack,null)
  const blocked=new World()
  blocked.add(0,3,20,1,30)
  evac.consider(t,blocked,pilot)
  assert.equal(t.attack,null)
  t.hp=0
  evac.consider(t,world,pilot)
  assert.equal(t.attack,null)
  t.hp=1
  evac.consider(t,world,pilot)
  assert.equal(t.attack.victim,runner)
  runner.pos.x=8
  evac.sweep(t,world,.59)
  assert.equal(evac.hit,0)
  boss.pos.set(0,0,0)
  runner.pos.set(2,0,24)
  const elbow=boss.body.limbs.find(l=>l.s===1).elbowMark
  elbow.cut=true
  evac.consider(boss,world,pilot)
  assert.equal(boss.attack,null)
  elbow.cut=false
  evac.consider(boss,world,pilot)
  assert.equal(boss.attack.type,'sweep')
  assert.ok(boss.attack.windup>1)
})

test('townspeople share three bounded draws and disappear in free flight',()=>{
  const evac=new Evacuation(),scene=new Scene(),view=new CrowdView(scene)
  const cam={position:v(0,10,50)},frustum={intersectsSphere:()=>true}
  view.update(evac,cam,frustum,true)
  assert.equal(scene.children.length,3)
  for(const mesh of scene.children){
    assert.ok(mesh.count>0&&mesh.count<=mesh.instanceMatrix.count)
    assert.ok(mesh.instanceMatrix.array.every(Number.isFinite))
  }
  const before=view.clothes.instanceMatrix.array.slice()
  evac.step(.1)
  view.update(evac,cam,frustum,true)
  assert.notDeepEqual(view.clothes.instanceMatrix.array,before)
  view.update(evac,cam,frustum,false)
  assert.ok(scene.children.every(m=>!m.count))
})

test('no names or life meters appear and only attacks against the pilot draw a warning',()=>{
  const c=new Combat(heightsRoster),cam=new PerspectiveCamera()
  const calls=[]
  const hud=new Instruments({getContext:()=>new Proxy({},{get:(_,key)=>(...args)=>calls.push([key,...args])})})
  hud.w=1280;hud.h=720
  const f={settings:{reticles:true},world:new World(),hooks:[],pos:v()}
  const t=c.titans[0]
  cam.position.set(0,20,90)
  cam.lookAt(t.pos)
  cam.updateMatrixWorld()
  t.chasing=true
  t.attack={type:'sweep',victim:{},age:.1,windup:.58}
  hud.combatHud(f,cam,c,null)
  assert.ok(!calls.some(([op])=>op==='fillText'||op==='fillRect'))
  t.attack={type:'grab',age:.1,windup:.4}
  hud.combatHud(f,cam,c,null)
  assert.deepEqual(calls.filter(([k])=>k==='fillText').map(([,text])=>text),['GRAB'])
})

test('the stance foot stays planted in both walk and sprint',()=>{
  const [t]=new Combat().titans
  const {ankle}=t.body.limbs[1]
  for(const speed of [.145,1]){
    t.speed=t.run*speed
    const length=strideLength(t)*t.height/10
    let planted
    for(let i=0;i<38;i++){
      t.stride=(.25+i/100)*2*Math.PI
      t.pos.z=t.z+i/100*length
      t.body.pose(t,v(),0)
      const point=ankle.localToWorld(v(0,-.34,0))
      planted??=point.z
      assert.ok(Math.abs(point.z-planted)<.015)
      assert.ok(Math.abs(point.y)<.02)
    }
  }
})

test('giants share textured surfaces but animate the skin of their jaws independently',()=>{
  const [t,u]=new Combat().titans
  const scene=new Scene(),cam={position:v(0,20,60)}
  const first=new TitanView(scene,t),second=new TitanView(scene,u)
  const skull=view=>view.batches.find(b=>b.shape==='skull').mesh.geometry.attributes.position
  for(const key of ['skin','cloth','hair']){
    assert.equal(first.materials[key].map,giantSurfaces()[key].map)
    assert.equal(first.materials[key].normalMap,second.materials[key].normalMap)
  }
  for(const g of Object.values(shapes)){
    assert.ok(g.attributes.position.array.every(Number.isFinite))
    assert.equal(g.attributes.uv.count,g.attributes.normal.count)
  }
  const before=skull(second).array.slice()
  t.body.jaw.rotation.x=.72
  first.update(t,cam,v(),true)
  assert.notDeepEqual(skull(first).array,before)
  assert.deepEqual(skull(second).array,before)
})
