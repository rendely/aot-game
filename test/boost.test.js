import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Flight} from '../src/flight.js'

test('gas thrust stays 60 degrees above horizontal across camera headings and pitches',()=>{
  const f=new Flight()
  for(const yaw of [0,Math.PI/2,-2.45,Math.PI]){
    for(const pitch of [-1.24,0,1.23]){
      f.yaw=yaw
      f.pitch=pitch
      f.basis()
      const d=f.boostDirection
      assert.ok(Math.abs(d.length()-1)<1e-10)
      assert.ok(Math.abs(d.dot(f.right))<1e-10)
      assert.ok(Math.abs(d.dot(f.forward)-.5)<1e-10)
      assert.ok(Math.abs(Math.atan2(d.y,d.dot(f.forward))-Math.PI/3)<1e-10)
    }
  }
})
