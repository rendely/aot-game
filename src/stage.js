import * as T from 'three'
import {Refills,canisterView} from './gas.js'
import {World} from './world.js'
import {buildCity} from './city.js'
import {makeSky} from './sky.js'
import {Pilot} from './pilot.js'
import {Combat} from './combat.js'
import {TitanView} from './titans.js'
import {BloodSpray} from './blood.js'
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
      const flags=buildCity(group,world,heights)
      const refills=new Refills(world)
      districts.set(heights,{group,world,flags,refills,canisters:canisterView(group,refills)})
    }
    district=districts.get(heights)
    scene.add(district.group)
    renderer.shadowMap.needsUpdate=true
    return district.world
  }
  selectDistrict(heights)
  const pilot=new Pilot(scene)
  const combat=new Combat()
  const giants=combat.titans.map(t=>new TitanView(scene,t))
  const blood=new BloodSpray(scene)
  const cam=chase.camera
  const resize=()=>{
    cam.aspect=innerWidth/innerHeight
    renderer.setPixelRatio(Math.min(devicePixelRatio,1.65,Math.sqrt(3200000/(innerWidth*innerHeight))))
    renderer.setSize(innerWidth,innerHeight,false)
  }
  resize()
  return {
    get refills(){return district.refills},
    renderer,get world(){return district.world},selectDistrict,cam,pilot,combat,resize,
    resetCamera(f){
      pilot.yaw=0
      chase.reset()
      chase.update(f,pilot,1,false)
    },
    paint(f,t,dt,intro){
      pilot.update(f,t,dt,intro,combat)
      chase.update(f,pilot,dt,intro)
      for(let i=0;i<giants.length;i++){
        const titan=combat.titans[i]
        if(intro)titan.body.pose(titan,chase.pivot,t)
        giants[i].update(titan,cam,chase.pivot,f.settings.titans)
      }
      blood.update(combat,dt)
      sky(t,cam)
      district.flags(t)
      district.canisters(t)
      renderer.render(scene,cam)
    }
  }
}
