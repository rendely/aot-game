import * as T from 'three'
import {World} from './world.js'
import {buildCity} from './city.js'
import {makeSky} from './sky.js'
import {Pilot} from './pilot.js'
import {ChaseCamera} from './view.js'

export function stage(canvas){
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'})
  const scene=new T.Scene(), world=new World(), chase=new ChaseCamera()
  const sky=makeSky(scene,renderer)
  const flags=buildCity(scene,world)
  const pilot=new Pilot(scene)
  const cam=chase.camera
  const resize=()=>{
    cam.aspect=innerWidth/innerHeight
    renderer.setPixelRatio(Math.min(devicePixelRatio,1.65,Math.sqrt(3200000/(innerWidth*innerHeight))))
    renderer.setSize(innerWidth,innerHeight,false)
  }
  resize()
  return {
    renderer,world,cam,pilot,resize,
    paint(f,t,dt,intro){
      pilot.update(f,t,dt,intro)
      chase.update(f,pilot,dt,intro)
      sky(t,cam)
      flags(t)
      renderer.render(scene,cam)
    }
  }
}
