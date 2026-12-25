import * as T from 'three'
import {Refills,canisterView} from './gas.js'
import {World} from './world.js'
import {buildCity} from './city.js'
import {makeSky} from './sky.js'
import {makeWater} from './water.js'
import {quality,pixelRatio,FrameBudget} from './lighting.js'
import {Pilot} from './pilot.js'
import {Combat,heightsRoster,patrols} from './combat.js'
import {Evacuation,CrowdView} from './evacuation.js'
import {TitanView} from './titans.js'
import {Exhaust} from './exhaust.js'
import {Grapples} from './grapples.js'
import {StrikeLens} from './lens.js'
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

export function stage(canvas,heights,graphics='balanced'){
  let profile=quality[graphics],budget=new FrameBudget()
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'})
  const scene=new T.Scene(), chase=new ChaseCamera()
  const sky=makeSky(scene,renderer,profile)
  const combat=new Combat(heightsRoster,new Evacuation())
  const crowd=new CrowdView(scene),openingCrowd=new Evacuation()
  const giants=combat.titans.map(t=>new TitanView(scene,t))
  const water=makeWater(sky.sky,giants)
  water.setSize(profile.mirror)
  const frustum=new T.Frustum(),projection=new T.Matrix4(),bounds=new T.Sphere()
  const districts=new Map()
  let district
  function setCityMaterials(){
    for(const child of district.group.children){
      const mats=child.userData.materials
      if(mats)child.material=profile===quality.performance?mats.fast:mats.full
    }
  }
  function selectDistrict(heights){
    if(district)scene.remove(district.group)
    if(!districts.has(heights)){
      const group=new T.Group(),world=new World()
      const flags=buildCity(group,world,heights)
      const refills=new Refills(world)
      districts.set(heights,{group,world,flags,refills,pools:water.district(group,heights),canisters:canisterView(group,refills)})
    }
    district=districts.get(heights)
    setCityMaterials()
    const roster=heights?heightsRoster:patrols
    if(combat.roster!==roster)combat.reset(roster)
    giants.forEach((view,i)=>view.group.visible=i<roster.length)
    scene.add(district.group)
    renderer.shadowMap.needsUpdate=true
    return district.world
  }
  selectDistrict(heights)
  const pilot=new Pilot(scene)
  const grapples=new Grapples(scene)
  const blood=new BloodSpray(scene)
  const jets=new Exhaust(scene),lens=new StrikeLens()
  const cam=chase.camera
  const resize=()=>{
    cam.aspect=innerWidth/innerHeight
    renderer.setPixelRatio(budget.scale*pixelRatio(profile,innerWidth,innerHeight,devicePixelRatio))
    renderer.setSize(innerWidth,innerHeight,false)
  }
  resize()
  return {
    hookContact:(hook,releasing)=>grapples.contact(hook,releasing),
    get refills(){return district.refills},
    renderer,get world(){return district.world},selectDistrict,cam,pilot,combat,resize,
    sampleFrame(ms){
      if(profile===quality.balanced&&budget.sample(ms))resize()
    },
    setQuality(name){
      budget=new FrameBudget()
      profile=quality[name]
      setCityMaterials()
      sky.shadows(profile)
      water.setSize(profile.mirror)
      if(profile===quality.performance){jets.grab.dispose();lens.screen.dispose()}
      resize()
    },
    resetCamera(f){
      jets.reset()
      grapples.reset()
      pilot.yaw=0
      chase.reset()
      chase.update(f,pilot,1,false)
    },
    paint(f,t,dt,intro){
      if(combat.capture){
        combat.capture.pose(pilot,cam)
        combat.capture.frame(cam,chase.pivot,f.settings.motion)
      }else{
        pilot.update(f,t,dt,intro,combat)
        chase.update(f,pilot,dt,intro)
      }
      frustum.setFromProjectionMatrix(projection.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse))
      for(let i=0;i<combat.titans.length;i++){
        const titan=combat.titans[i]
        if(intro)titan.body.pose(titan,chase.pivot,t)
        const view=giants[i]
        view.update(titan,cam,chase.pivot,f.settings.titans,titan===combat.capture?.t)
        // Cull all body parts together, leaving their pose available to the mirror.
        bounds.center.copy(view.shadow.position).y=titan.height*.45
        bounds.radius=titan.height*(titan.fall>0?1.25:.88)
        if(!frustum.intersectsSphere(bounds))for(const {mesh} of view.batches)mesh.visible=false
      }
      // Animate the street on the title screen without spending the first
      // wave of runners or advancing combat before the player takes off.
      if(intro&&f.settings.titans)openingCrowd.step(dt)
      crowd.update(intro?openingCrowd:combat.evacuation,cam,frustum,f.settings.titans)
      const distort=profile!==quality.performance&&f.settings.motion&&f.settings.distortion!==false
      grapples.update(f,pilot,cam,dt)
      jets.update(f,pilot,cam,combat,t,dt,distort)
      blood.update(combat,dt,district.world,f.settings.motion)
      sky.update(t,cam)
      district.flags(t)
      district.canisters(t)
      water.draw(renderer,cam,district.pools,t)
      renderer.render(scene,cam)
      if(distort)lens.draw(renderer,cam,combat)
    }
  }
}
