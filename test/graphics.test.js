import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {quality,pixelRatio,FrameBudget} from '../src/lighting.js'
import {v} from '../src/math.js'
import {Pilot} from '../src/pilot.js'
import {relief,streetOcclusion} from '../src/relief.js'
import {makeWater,reflectCamera,waterLevel} from '../src/water.js'
import {World} from '../src/world.js'

test('graphics profiles bound the internal buffer independently of Retina scaling',()=>{
  for(const profile of Object.values(quality)){
    for(const [w,h,dpr] of [[1280,720,1],[1440,900,2],[3840,2160,2]]){
      const r=pixelRatio(profile,w,h,dpr)
      assert.ok(r<=dpr&&r>0&&r<=profile.ratio)
      assert.ok(w*h*r*r<=profile.pixels+1)
    }
  }
})

test('adaptive resolution ignores pauses, backs off in steps and recovers slowly',()=>{
  const budget=new FrameBudget()
  const sample=(count,ms)=>{
    let changed=0
    for(let j=0;j<count;j++)if(budget.sample(ms))changed++
    return changed
  }
  assert.equal(sample(20,250),0)
  assert.equal(sample(59,30),0)
  assert.equal(sample(1,30),1)
  assert.equal(budget.scale,.85)
  assert.equal(sample(120,30),1)
  assert.equal(budget.scale,.7)
  assert.equal(sample(600,16),0)
  assert.equal(sample(800,16),2)
  assert.equal(budget.scale,1)
})

test('tile maps are reproducible, share occlusion and roughness, and have unit normals',()=>{
  const n=128,make=()=>relief('tiles',n,new Uint8ClampedArray(n*n*4).fill(180))
  const {aoMap,roughnessMap,normalMap}=make()
  assert.equal(aoMap,roughnessMap)
  const ns=normalMap.image.data,channels=aoMap.image.data
  assert.deepEqual(ns,make().normalMap.image.data)
  assert.equal(normalMap.wrapS,T.RepeatWrapping)
  assert.equal(normalMap.generateMipmaps,true)
  for(let j=0;j<ns.length;j+=4){
    const length=Math.hypot(ns[j]-128,ns[j+1]-128,ns[j+2]-128)
    assert.ok(Math.abs(length-127)<2)
  }
  const seam=4*(8*n),crown=seam+4*5
  assert.ok(channels[seam]<channels[crown])
  assert.ok(channels[seam+1]>channels[crown+1])
})

test('street occlusion follows a wall footprint and leaves room under a bridge',()=>{
  const world=new World()
  world.add(0,0,6,6,12)
  world.add(20,0,6,6,15,0,0,12)
  const map=streetOcclusion(world)
  const {data,width}=map.image
  const at=x=>data[width*width/2+Math.floor(width/2+x*width/568)]
  assert.equal(map.channel,1)
  assert.ok(at(3)<at(5)&&at(5)<at(8))
  assert.equal(at(20),255)
})

test('water projection is locked to the surface through roll, pitch and zoom',()=>{
  const cam=new T.PerspectiveCamera(76,1.6,.06,900)
  const mirror=new T.PerspectiveCamera(),matrix=new T.Matrix4()
  cam.position.set(6,13,71)
  cam.rotation.set(-.35,.23,.31,'YXZ')
  cam.updateMatrixWorld()
  reflectCamera(cam,mirror,matrix)
  assert.ok(Math.abs(mirror.position.y+cam.position.y-2*waterLevel)<1e-8)
  for(const point of [v(-4,waterLevel,42),v(5,waterLevel,53),v(0,waterLevel,0)]){
    const original=point.clone().project(cam)
    const reflected=point.clone().applyMatrix4(matrix)
    original.y*=-1
    assert.ok(original.distanceTo(reflected)<1e-8)
  }
})

test('all pools share a single nearby reflection and performance skips that pass',()=>{
  const sky=new T.Mesh(new T.PlaneGeometry(),new T.ShaderMaterial({uniforms:{pano:{value:null}}}))
  const water=makeWater(sky,[]),area=water.district(new T.Group(),true)
  const cam=new T.PerspectiveCamera(65,1.6,.06,900)
  const prev={},targets=[]
  let passes=0
  const renderer={getRenderTarget:()=>prev,setRenderTarget:t=>targets.push(t),render(){passes++}}
  cam.position.set(0,6,74)
  cam.lookAt(0,0,44)
  cam.updateMatrixWorld()
  water.setSize(quality.balanced.mirror)
  water.draw(renderer,cam,area,1)
  assert.equal(passes,1)
  assert.equal(targets[0].width,384)
  assert.equal(targets[1],prev)
  cam.position.set(200,6,200)
  cam.updateMatrixWorld()
  water.draw(renderer,cam,area,2)
  assert.equal(passes,1)
  cam.position.set(0,6,74)
  cam.updateMatrixWorld()
  let disposed=false
  targets[0].addEventListener('dispose',()=>{disposed=true})
  water.setSize(quality.performance.mirror)
  water.draw(renderer,cam,area,3)
  assert.equal(disposed,true)
  assert.equal(passes,1)
  assert.equal(area.water.visible,true)
  assert.equal(area.water.material.uniforms.mirrorStrength.value,0)
})

test('pilot batches leave the scarf, blade trail and grapple ports independent',()=>{
  const pilot=new Pilot(new T.Scene())
  let rigid=0,moving=0
  pilot.root.traverse(m=>{
    if(!m.isMesh)return
    if(m.userData.deforming)moving++
    else{
      rigid++
      const {position,finish}=m.geometry.attributes
      assert.equal(position.count,finish.count)
      assert.ok(position.array.every(Number.isFinite))
    }
  })
  assert.equal(moving,3)
  assert.ok(rigid>0&&rigid<=16)
  assert.equal(pilot.ports.length,2)
  assert.ok(pilot.ports[0].getWorldPosition(v()).distanceTo(pilot.ports[1].getWorldPosition(v()))>.5)
})
