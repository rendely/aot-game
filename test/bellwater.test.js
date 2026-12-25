import {test} from 'node:test'
import assert from 'node:assert/strict'
import {outerRoutes} from '../src/bellwater.js'
import {buildCity} from '../src/city.js'
import {Flight} from '../src/flight.js'
import {Refills} from '../src/gas.js'
import {v} from '../src/math.js'
import {ChaseCamera} from '../src/view.js'
import {World,gate,LIMIT,NORTH} from '../src/world.js'

const dt=1/120
const settings={assist:true,boost:1.85,gravity:1.6,pull:1.65,motion:true}
const silent={event(){}}
const up=v(0,1,0),north=v(0,0,-1)

for(const heights of [true,false]){
  const name=heights?'Kestrel Heights':'Kestrel District'
  const world=new World()
  buildCity(null,world,heights)

  test(name+' connects to Bellwater on foot and above the curtain wall',()=>{
    const f=new Flight(world,{...settings,flow:true},silent)
    f.reset(v(0,0,-LIMIT+17))
    f.gasFraction=0
    f.keys.add('KeyW')
    for(let i=0;i<650;i++)f.step(dt)
    assert.ok(f.pos.z<gate.exit-20&&f.grounded)
    f.yaw=Math.PI
    for(let i=0;i<650;i++)f.step(dt)
    assert.ok(f.pos.z>-LIMIT+10&&f.grounded)
    f.reset(v(100,70,-LIMIT+10))
    f.grounded=false
    f.velocity.z=-60
    for(let i=0;i<70;i++)f.step(dt)
    assert.ok(f.pos.z<gate.exit-5&&!f.grounded)
  })

  for(const flow of [true,false])test(name+' launches from all three platforms with stock '+(flow?'Flow':'Classic')+' hooks',()=>{
    for(const {name,start} of outerRoutes){
      const chase=new ChaseCamera(),pilot={root:{},shadow:{}}
      chase.camera.aspect=16/9
      const f=new Flight(world,{...settings,flow},silent,chase.camera)
      assert.equal(world.floor(start),start.y,name)
      f.reset(start)
      chase.update(f,pilot,1,false)
      f.keys.add('Mouse0')
      f.keys.add('Mouse2')
      let caught=false
      for(let i=0;i<180;i++){
        f.step(dt)
        if(i%2)chase.update(f,pilot,dt*2,false)
        if(f.hooks.every(h=>h.caught)){
          caught=true
          assert.ok(f.hooks.every(h=>h.point.z<gate.exit-45),name)
        }
      }
      assert.ok(caught&&start.z-f.pos.z>70&&!f.grounded&&!f.wallHook,name)
    }
  })

  test(name+' provides an open low line, a high window and solid overhead catches',()=>{
    assert.equal(world.cast(v(0,7,-250),north,310,null,.5),310)
    assert.equal(world.cast(v(0,34,-510),north,40),40)
    for(const y of [24,47])assert.equal(world.cast(v(0,y,-510),north,40),17)
    assert.ok(Math.abs(world.cast(v(0,0,-466),up,20)-10)<.1)
    assert.equal(world.cast(v(-150,0,-373),up,50),25)
    assert.equal(world.cast(v(143,0,-347),up,50),27) // suspended load
    assert.equal(world.cast(v(143,32,-347),up,50),11) // crane arm
    assert.equal(world.cast(v(130,5,-409),up,30),13.5) // ship's lower yard
    assert.equal(world.floor(v(155,80,-574)),77)
    assert.equal(world.cast(v(-150,45,-380),north,40),13.5)
    assert.equal(world.cast(v(-141,45,-380),north,40),40)
  })

  test(name+' allows street hooks up to the new north wall and keeps the other limits',()=>{
    const f=new Flight(world,settings,silent),hit={}
    assert.equal(f.sightHit(v(0,8,-450),v(0,-1,0),20,hit),8)
    assert.equal(hit.object.top,0)
    assert.equal(f.sightHit(v(0,8,NORTH-20),v(0,-1,0),20,hit),20)
    assert.equal(hit.object,null)
    assert.equal(world.cast(v(60,5,NORTH+10),north,30),10)
    for(const [x,z] of [[65,NORTH-5],[0,LIMIT+5],[LIMIT+5,-400],[-LIMIT-5,-400]]){
      f.reset(v(x,84,z))
      f.grounded=false
      f.velocity.set(Math.abs(x)>LIMIT?Math.sign(x)*40:0,0,Math.abs(x)>LIMIT?0:Math.sign(z)*40)
      f.step(dt)
      assert.equal(f.pos.x,x)
      assert.equal(f.pos.z,z)
    }
  })

  test(name+' guides an empty pilot to fuel on the same side of the wall',()=>{
    const f=new Flight(world,settings,silent),fuel=new Refills(world)
    for(const z of [-264,-284]){
      f.reset(v(155,0,z))
      f.gasFraction=0
      fuel.step(f,dt)
      assert.equal(fuel.nearest.z<gate.exit,z<gate.exit)
    }
    assert.ok(world.refillSites.some(p=>p.y>40))
    for(const station of world.refillSites){
      const floor=world.floor(station)
      assert.equal(station.y-floor,1)
      assert.equal(world.cast(station,up,2,null,.4),2)
    }
  })
}
