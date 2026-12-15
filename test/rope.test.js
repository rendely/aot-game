import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Flight} from '../src/flight.js'
import {World} from '../src/world.js'
import {Rope} from '../src/rope.js'
import {v} from '../src/math.js'

const dt=1/120
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+' vs '+b)
function move(f,x,y,z){
  f.pos.set(x,y-1.05,z)
  f.basis()
}
function rig(flow=false){
  const f=new Flight(new World(),{flow,chain:true,gravity:1,boost:1,pull:1,grappleSpeed:180},{event(){}})
  f.grounded=false
  f.coyote=0
  return f
}
function attach(f,b,point,i=0,swing=false){
  const h=f.hooks[i]
  f.keys.add(i?'KeyE':'KeyQ')
  h.preview.copy(point)
  h.target=b
  f.fire(h,swing)
  h.age=h.travel
  f.cables(dt,false)
  assert.ok(h.caught&&!h.rope.edge)
  return h
}

for(const flow of [false,true]){
  const model=flow?'Flow':'Classic'
  test(model+' pulls around a wall corner, slides along it and unwraps without firing again',()=>{
    const f=rig(flow),wall=f.world.add(0,0,10,10,25)
    move(f,8,8,9)
    const h=attach(f,wall,v(0,8,5))
    h.age=1
    f.velocity.set(0,0,-30)
    move(f,8,8,1)
    f.cables(dt,false)
    assert.ok(h.caught&&h.rope.edge&&!h.pinned)
    near(h.pivot.distanceTo(v(5,8,5)),0)
    near(h.rope.tail,5)
    near(f.pull.clone().normalize().distanceTo(v(-.6,0,.8)),0)
    const edge=h.rope.edge
    move(f,8,14,1)
    f.cables(dt,false)
    assert.equal(h.rope.edge,edge)
    near(h.pivot.y,11)
    f.velocity.set(0,0,0)
    move(f,8,14,7)
    f.cables(dt,false)
    assert.ok(h.caught&&!h.rope.edge&&h.age>1)
    near(h.rope.tail,0)
    near(h.tip.distanceTo(v(0,8,5)),0)
    near(h.dir.distanceTo(h.point.clone().sub(f.origin).normalize()),0)
  })

  test(model+' falls past a roof lip and hangs from the unused portion of the swing line',()=>{
    const f=rig(flow),roof=f.world.add(0,0,10,10,10)
    move(f,8,13,0)
    const h=attach(f,roof,v(0,10,0),0,true)
    const length=h.length
    f.velocity.set(0,-8,0)
    for(let i=0;i<100;i++){
      f.step(dt)
      f.basis()
      assert.ok(h.caught&&h.swing&&!h.pinned)
      near(h.length,length)
      // Wall collision runs after the rope constraint and can push the
      // rig a few millimetres out when it hits the face at the bottom.
      const tolerance=f.nearWall>0?.005:1e-6
      assert.ok(f.origin.distanceTo(h.pivot)+h.rope.tail<=length+tolerance)
    }
    near(h.pivot.distanceTo(v(5,10,0)),0)
    near(h.rope.tail,5)
    assert.ok(f.origin.y<7&&f.pull.length()===0)
  })
}

test('boost locks the entire bent path and release retracts around the corner at the selected speed',()=>{
  const f=rig(),roof=f.world.add(0,0,10,10,10)
  move(f,8,13,0)
  const h=attach(f,roof,v(0,10,0))
  move(f,8,6,0)
  f.cables(dt,false,true)
  near(h.length,10)
  f.keys.clear()
  for(let i=1;i<=7;i++){
    f.cables(dt,false)
    assert.equal(h.returning,i<7)
    assert.equal(!!h.rope.edge,i<=3)
    const expected=i<=3?v(i*1.5,10,0):v(5,10,0).addScaledVector(v(.6,-.8,0),Math.min(i*1.5-5,5))
    near(h.tip.distanceTo(expected),0)
  }
})

test('each reel wraps independently and a reset removes both bends',()=>{
  const f=rig(),roof=f.world.add(0,0,10,10,10)
  move(f,8,13,0)
  const a=attach(f,roof,v(0,10,-3)),b=attach(f,roof,v(0,10,3),1)
  move(f,8,6,0)
  f.cables(dt,false)
  near(a.pivot.z,-1.5)
  near(b.pivot.z,1.5)
  f.keys.delete('KeyQ')
  f.cables(dt,false)
  assert.ok(a.returning&&b.caught&&b.rope.edge)
  f.reset()
  assert.ok(f.hooks.every(h=>!h.rope.edge&&h.rope.tail===0))
})

test('a different building can support the line, but a path requiring two bends releases it',()=>{
  const f=rig(),wall=f.world.add(0,13,10,2,30)
  f.world.add(0,0,10,10,20)
  move(f,15,8,0)
  const h=attach(f,wall,v(0,8,12))
  move(f,7,8,0)
  f.cables(dt,false)
  assert.ok(h.caught&&h.object===wall)
  near(h.pivot.distanceTo(v(5,8,5)),0)
  move(f,0,8,-9)
  f.cables(dt,false)
  assert.ok(!h.active&&h.returning&&!h.rope.edge)
})

test('the range allowance includes both legs of a wrap',()=>{
  const f=rig(),roof=f.world.add(0,0,30,30,25)
  f.settings.grappleRange=20
  move(f,16,28,0)
  const h=attach(f,roof,v(0,25,0))
  move(f,16,12,0)
  assert.ok(f.origin.distanceTo(h.point)<26)
  f.cables(dt,false)
  assert.ok(!h.active&&h.returning)
})

test('gable ridges, sloped eaves, tower hips and bridge undersides use actual collision edges',()=>{
  for(const [rise,axis,bottom,from,to,expected] of [
    [5,0,0,v(-4,12,0),v(4,11,0),v(0,15,0)],
    [5,1,0,v(0,6,8),v(0,13,2),v(0,10,5)],
    [5,2,0,v(3,11,4),v(4,11,2),null],
    [0,0,8,v(8,9,0),v(0,8,0),v(5,8,0)]
  ]){
    const w=new World(),r=new Rope()
    w.add(0,0,10,10,10,rise,axis,bottom)
    assert.ok(r.route(w,from,to)&&r.edge)
    if(expected)near(r.bend.distanceTo(expected),0)
    else{
      near(r.bend.x,r.bend.z)
      near(r.bend.y,15-r.bend.x)
    }
  }
})
