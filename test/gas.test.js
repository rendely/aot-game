import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Group} from 'three'
import {buildCity} from '../src/city.js'
import {Flight} from '../src/flight.js'
import {canisterView,Refills} from '../src/gas.js'
import {World} from '../src/world.js'
import {v} from '../src/math.js'

const dt=1/120
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,a+' vs '+b)
function rig(flow=true){
  const events=[],world=new World()
  const f=new Flight(world,{flow,gravity:1.6,boost:1.85,pull:1.65},{event:key=>events.push(key)})
  f.reset(v(0,20,0))
  f.grounded=false
  f.pitch=0
  f.basis()
  return {f,world,events}
}

for(const flow of [false,true]){
  test((flow?'Flow':'Classic')+' charges successful launches and powered reels but not misses or retraction',()=>{
    const {f,world}=rig(flow)
    f.keys.add('KeyQ')
    f.keys.add('KeyE')
    f.cables(dt,false)
    assert.equal(f.gas,100)
    world.add(0,-30,60,2,40)
    f.aimTimer=0
    f.cables(dt,false)
    near(f.gas,97)
    for(let i=0;i<20&&!f.hooks.every(h=>h.caught);i++)f.cables(dt,false)
    assert.ok(f.hooks.every(h=>h.caught))
    const start=f.gas
    for(let i=0;i<120;i++)f.cables(dt,false)
    near(f.gas,start-5)
    f.keys.clear()
    for(let i=0;i<120;i++)f.cables(dt,false)
    near(f.gas,start-5)
  })

  test((flow?'Flow':'Classic')+' jets spend gas and an empty tank still permits jumping',()=>{
    const {f}=rig(flow)
    f.settings.gasCapacity=25
    f.keys.add('ShiftLeft')
    for(let i=0;i<120;i++)f.step(dt)
    near(f.gas,16)
    f.keys.clear()
    f.keys.add('KeyC')
    for(let i=0;i<12;i++)f.step(dt)
    near(f.gas,15.5)
    f.keys.add('ShiftLeft')
    for(let i=0;i<300;i++)f.step(dt)
    assert.equal(f.gas,0)
    assert.ok(!f.boosting&&!f.diving)
    f.pos.y=0
    f.grounded=true
    f.jump=.1
    f.step(dt)
    assert.ok(f.velocity.y>0&&!f.boosting)
    f.reset()
    assert.equal(f.gas,25)
  })
}

test('empty reels disengage, return, and cannot auto-chain until refilled',()=>{
  const {f,world,events}=rig()
  f.settings.chain=true
  world.add(0,-30,60,2,40)
  f.keys.add('KeyQ')
  f.gasFraction=.016
  for(let i=0;i<50;i++)f.step(dt)
  assert.equal(f.gas,0)
  assert.ok(f.hooks.every(h=>!h.active&&!h.returning&&!h.target))
  assert.equal(events.filter(e=>e==='hook').length,1)
  f.gasFraction=1
  for(let i=0;i<6;i++)f.step(dt)
  assert.ok(f.hooks[0].active)
})

for(const heights of [true,false]){
  test('reachable street and rooftop pickups fully refill, disappear and respawn with heights='+heights,()=>{
    const {f,world,events}=rig()
    buildCity(null,world,heights)
    const pool=new Refills(world),group=new Group(),paint=canisterView(group,pool)
    f.settings.gasCapacity=235
    const street=pool.spots.filter(s=>s.pos.y<2)
    assert.ok(street.length>=50&&pool.spots.length>street.length+20)
    for(const spot of pool.spots){
      const floor=world.floor(spot.pos)
      assert.ok(spot.pos.y>floor&&spot.pos.y-floor<1.5)
      f.pos.copy(spot.pos).setY(floor)
      pool.step(f,dt)
      assert.equal(spot.wait,0)
      f.gasFraction=.01
      pool.step(f,dt)
      assert.equal(f.gas,235)
      assert.equal(spot.wait,30)
      paint(0)
      assert.equal(group.children[1].count,pool.spots.length-1)
      assert.equal(group.children[2].count,pool.spots.length-1)
      assert.equal(group.children[2].instanceMatrix,group.children[1].instanceMatrix)
      f.gasFraction=0
      pool.step(f,1)
      assert.equal(f.gas,0)
      assert.ok(pool.nearest.y<2)
      pool.step(f,29)
      assert.equal(f.gas,235)
      pool.reset()
      paint(1)
      assert.equal(group.children[1].count,pool.spots.length)
      assert.equal(group.children[2].count,pool.spots.length)
    }
    assert.equal(events.filter(key=>key==='refill').length,pool.spots.length*2)
  })
}
