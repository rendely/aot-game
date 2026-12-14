import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Flight,pullScale} from '../src/flight.js'
import {World} from '../src/world.js'

const dt=1/120
const curves=['burst','constant','ramp']
function approach(curve,pull=1,height=18){
  const world=new World()
  world.add(0,-61,100,2,120)
  const f=new Flight(world,{flow:true,flowCurve:curve,pull,boost:1,gravity:1,assist:false,chain:false},{event(){}})
  f.pos.set(0,40,0)
  f.grounded=false
  f.coyote=0
  f.pitch=Math.atan2(height,60)
  f.velocity.set(0,-22,-42)
  f.keys.add('KeyE')
  return f
}

test('pull profiles have distinct starts, transitions and sustained drive',()=>{
  const times=[0,.1,.2,.25,.5,2]
  assert.deepEqual(times.map(t=>pullScale('constant',t)),[1,1,1,1,1,1])
  assert.deepEqual(times.map(t=>pullScale('ramp',t)),[0,.5,1,1,1,1])
  const burst=times.map(t=>pullScale('burst',t))
  assert.equal(burst[0],1.75)
  assert.ok(burst[0]>burst[1]&&burst[1]>burst[2]&&burst[2]>burst[3])
  assert.deepEqual(burst.slice(3),[1.25,.75,.75])
})

test('a second hook gets its own initial pull after travel, even on a re-fire',()=>{
  for(const flow of [true,false]){
    const f=approach('burst')
    f.settings.flow=flow
    f.settings.classicCurve='burst'
    f.velocity.set(0,0,0)
    f.basis()
    const [left,right]=f.hooks
    // Hold the rig fixed to measure only the rate of reeling.
    for(let i=0;i<80;i++)f.cables(dt,false)
    for(let attempt=0;attempt<2;attempt++){
      f.keys.add('KeyQ')
      f.cables(dt,false)
      const length=left.length
      assert.ok(left.active&&!left.caught)
      for(let i=0;i<60&&left.age+dt<left.travel;i++)f.cables(dt,false)
      assert.equal(left.length,length)
      const other=right.length
      f.cables(dt,false)
      assert.ok(length-left.length>31*1.7*dt)
      assert.ok(Math.abs(other-right.length-31*.75*dt)<1e-8)
      f.keys.delete('KeyQ')
      f.cables(dt,false)
      assert.ok(!left.active&&right.active)
      for(let i=0;i<60&&left.returning;i++)f.cables(dt,false)
      assert.ok(!left.returning)
    }
  }
})

test('high forward catches arrest a fall without killing forward speed',t=>{
  // 550 m/s matches the original 115 ms catch on this shot. Also test
  // the extra drop before contact at the slower default speed.
  for(const fast of [false,true])for(const paired of [false,true]){
    const drops=curves.map(curve=>{
      const f=approach(curve)
      if(fast)f.settings.grappleSpeed=550
      if(paired)f.keys.add('KeyQ')
      let ticks=0,lowest=f.pos.y
      while(f.velocity.y<0&&ticks<120){
        f.step(dt)
        lowest=Math.min(lowest,f.pos.y)
        ticks++
      }
      assert.ok(f.velocity.y>=0&&f.velocity.z< -38)
      assert.ok(!f.grounded&&!f.wallHook&&f.hooks[1].caught)
      const drop=40-lowest
      t.diagnostic(`${f.grappleSpeed} m/s ${paired?'Double':'Single'} ${curve} at 1× dropped ${drop.toFixed(2)} m in ${(ticks*dt).toFixed(3)} s`)
      return drop
    })
    assert.ok(drops[0]<drops[1]&&drops[1]<drops[2])
    assert.ok(drops[0]<(fast?5:7)&&drops[2]<(fast?10:12))
  }
})

test('a low shot, a deliberate dive and a passive cable still allow descent',()=>{
  for(const curve of curves){
    const low=approach(curve,1,-15),dive=approach(curve),passive=approach(curve,0)
    dive.keys.add('KeyC')
    for(const f of [low,dive,passive]){
      for(let i=0;i<48;i++)f.step(dt)
      assert.ok(f.hooks[1].caught&&f.velocity.y< -18)
    }
    assert.equal(passive.pull.length(),0)
    assert.ok(dive.diving&&dive.velocity.y< -30)
  }
})

test('a gentle descent recovers on the default curve and release returns control to gravity',()=>{
  const f=approach()
  f.velocity.y=-5
  for(let i=0;i<60;i++)f.step(dt)
  assert.ok(f.velocity.y>0&&f.pos.y>37)
  const before=f.velocity.y
  f.keys.clear()
  f.step(dt)
  assert.ok(!f.hooks[1].active&&f.velocity.y<before)
  assert.equal(f.pull.length(),0)
})

test('4× catches sooner than the old slider maximum and stays within the flight speed limit',()=>{
  for(const curve of curves){
    const a=approach(curve,1.8),b=approach(curve,4)
    for(const f of [a,b]){
      for(let i=0;i<30;i++)f.step(dt)
    }
    assert.ok(b.velocity.y>a.velocity.y)
    for(let i=0;i<240;i++){
      b.step(dt)
      assert.ok(b.velocity.length()<=74.001)
      assert.ok(b.pos.toArray().every(Number.isFinite))
    }
  }
})
