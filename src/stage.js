import * as T from 'three'
import {World} from './world.js'
import {buildCity} from './city.js'
import {makeSky} from './sky.js'
import {Pilot} from './pilot.js'
import {ChaseCamera} from './view.js'

export function stage(canvas,heights){
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'})
  const scene=new T.Scene(), chase=new ChaseCamera()
  const sky=makeSky(scene,renderer)
  const districts=new Map()
  let district
  function selectDistrict(heights){
    if(district)scene.remove(district.group)
    if(!districts.has(heights)){
      const group=new T.Group(),world=new World()
      districts.set(heights,{group,world,flags:buildCity(group,world,heights)})
    }
    district=districts.get(heights)
    scene.add(district.group)
    renderer.shadowMap.needsUpdate=true
    return district.world
  }
  selectDistrict(heights)
  const pilot=new Pilot(scene)
  const cam=chase.camera
  const resize=()=>{
    cam.aspect=innerWidth/innerHeight
    renderer.setPixelRatio(Math.min(devicePixelRatio,1.65,Math.sqrt(3200000/(innerWidth*innerHeight))))
    renderer.setSize(innerWidth,innerHeight,false)
  }
  resize()
  return {
    renderer,get world(){return district.world},selectDistrict,cam,pilot,resize,
    resetCamera(f){
      pilot.yaw=0
      chase.reset()
      chase.update(f,pilot,1,false)
    },
    paint(f,t,dt,intro){
      pilot.update(f,t,dt,intro)
      chase.update(f,pilot,dt,intro)
      sky(t,cam)
      district.flags(t)
      renderer.render(scene,cam)
    }
  }
}
