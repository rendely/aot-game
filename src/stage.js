import * as T from 'three'
import {Refills,canisterView} from './gas.js'
import {World} from './world.js'
import {buildCity} from './city.js'
import {makeSky} from './sky.js'
import {Pilot} from './pilot.js'
import {Combat,heightsRoster,patrols} from './combat.js'
import {TitanView} from './titans.js'
import {BloodSpray} from './blood.js'
import {ChaseCamera} from './view.js'

// The impact hold and the capture sequence run on wall time. Return only
// elapsed world time for the camera, pilot, trails and scenery.
export function tick(f,refills,step){
  const combat=f.combat
  if(combat.defeated){
    combat.capture?.advance(step,f.sound)
    return 0
  }
  if(combat.hitPause>1e-6){
    combat.hitPause=Math.max(0,combat.hitPause-step)
    return 0
  }
  const dt=step*combat.timeScale
  f.step(dt)
  combat.step(f,dt)
  if(!combat.defeated)refills.step(f,dt)
  return dt
}

export function stage(canvas,heights){
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'})
  const scene=new T.Scene(), chase=new ChaseCamera()
  const sky=makeSky(scene,renderer)
  const combat=new Combat(heightsRoster)
  const giants=combat.titans.map(t=>new TitanView(scene,t))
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
    const roster=heights?heightsRoster:patrols
    if(combat.roster!==roster)combat.reset(roster)
    giants.forEach((view,i)=>view.group.visible=i<roster.length)
    scene.add(district.group)
    renderer.shadowMap.needsUpdate=true
    return district.world
  }
  selectDistrict(heights)
  const pilot=new Pilot(scene)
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
      if(combat.capture){
        combat.capture.pose(pilot)
        combat.capture.frame(cam,chase.pivot,f.settings.motion)
      }else{
        pilot.update(f,t,dt,intro,combat)
        chase.update(f,pilot,dt,intro)
      }
      for(let i=0;i<combat.titans.length;i++){
        const titan=combat.titans[i]
        if(intro)titan.body.pose(titan,chase.pivot,t)
        giants[i].update(titan,cam,chase.pivot,f.settings.titans,titan===combat.capture?.t)
      }
      blood.update(combat,dt)
      sky(t,cam)
      district.flags(t)
      district.canisters(t)
      renderer.render(scene,cam)
    }
  }
}
