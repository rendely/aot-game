import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Scene} from 'three'
import {Flight} from '../src/flight.js'
import {Pilot} from '../src/pilot.js'
import {World} from '../src/world.js'

const dt=1/120
const rig=()=>new Flight(new World(),{gravity:1.6,boost:1.85,tricks:true},{event(){}})

test('each shuffle mixes flips, spins and plain jumps without changing movement',()=>{
  const f=rig(),plain=rig(),pilot=new Pilot(new Scene()),draws=[]
  plain.settings.tricks=false
  for(let i=0;i<6;i++){
    for(const flight of [f,plain]){
      flight.reset()
      flight.jump=.15
      for(let tick=0;tick<23;tick++)flight.step(dt)
    }
    draws.push(f.trick.kind)
    pilot.update(f,0,dt,false)
    assert.equal(Math.abs(pilot.pivot.quaternion.w)<.2,!!f.trick.kind)
    assert.equal(plain.trick,null)
    assert.deepEqual(f.pos,plain.pos)
    assert.deepEqual(f.velocity,plain.velocity)
  }
  assert.deepEqual(draws.sort(),['back','front','left',null,null,'right'])
})

test('midair boost draws once per press, respects the checkbox and resets on dash',()=>{
  const f=rig()
  f.grounded=false
  f.keys.add('ShiftLeft')
  f.step(dt)
  assert.ok(f.trick)
  for(let tick=0;tick<90;tick++)f.step(dt)
  assert.equal(f.trick,null)
  assert.equal(f.tricks.length,5)
  f.keys.clear()
  f.step(dt)
  f.keys.add('ShiftLeft')
  f.step(dt)
  assert.ok(f.trick)
  f.beginDash(f.forward,100,.2)
  assert.equal(f.trick,null)
})
