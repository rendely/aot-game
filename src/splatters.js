import * as T from 'three'
import {clamp,v} from './math.js'

const capacity=96
const floor=.106
const up=v(0,1,0)

// One pool of surface marks shared across the whole district. Orient the
// long axis with the arriving drop, including on sloped roofs.
export class Splatters {
  cursor=0
  hit={}
  dir=v()
  normal=v()
  point=v()
  tangent=v()
  side=v()
  slots=Array.from({length:capacity},()=>({matrix:new T.Matrix4(),life:0}))
  constructor(scene,noise){
    const geometry=new T.PlaneGeometry()
    const fade=new T.InstancedBufferAttribute(new Float32Array(capacity*2),2)
    geometry.setAttribute('fadeSeed',fade.setUsage(T.DynamicDrawUsage))
    const material=new T.ShaderMaterial({
      transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,
      uniforms:{noiseMap:{value:noise}},
      vertexShader:`
        attribute vec2 fadeSeed;
        varying vec2 st,phase;
        void main(){
          st=position.xy*2.;
          phase=fadeSeed;
          gl_Position=projectionMatrix*viewMatrix*instanceMatrix*vec4(position,1.);
        }`,
      fragmentShader:`
        uniform sampler2D noiseMap;
        varying vec2 st,phase;
        void main(){
          vec3 n=texture2D(noiseMap,st*.31+phase.y).rgb;
          float r=length(st+.24*(n.rg-.5));
          float edge=.41+.4*(n.g-.5)-r;
          float satellite=smoothstep(.68,.76,n.b)*(1.-smoothstep(.56,.9,r));
          float a=max(satellite,smoothstep(-.035,.035,edge))*phase.x;
          vec3 color=mix(vec3(.24,.002,.028),vec3(.59,.019,.041),n.g);
          color+=vec3(.17,.051,.03)*smoothstep(.72,.8,n.r);
          gl_FragColor=vec4(color,a*.91);
        }`
    })
    const mesh=this.mesh=new T.InstancedMesh(geometry,material,capacity)
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    mesh.frustumCulled=false
    mesh.visible=false
    mesh.renderOrder=3
    scene.add(mesh)
  }
  clear(){
    for(const s of this.slots)s.life=0
    this.cursor=0
    this.mesh.visible=false
  }
  land(world,start,end,radius){
    const {dir,hit,point,normal,tangent,side}=this
    const length=dir.subVectors(end,start).length()
    if(length<1e-6)return false
    dir.multiplyScalar(1/length)
    const distance=world.cast(start,dir,length,hit)
    if(hit.object){
      if(distance===0)return true
      point.copy(start).addScaledVector(dir,distance)
      for(const [x,y,z,d] of hit.object.planes){
        if(x*dir.x+y*dir.y+z*dir.z<0&&Math.abs(x*point.x+y*point.y+z*point.z-d)<1e-4){
          normal.set(x,y,z).normalize()
          break
        }
      }
      point.addScaledVector(normal,.012)
    }else{
      if(end.y>floor||start.y<=floor)return false
      point.copy(start).addScaledVector(dir,(floor-start.y)/dir.y)
      normal.copy(up)
    }
    if(radius<.044)return true
    tangent.copy(dir).projectOnPlane(normal)
    const grazing=tangent.length()
    if(grazing<.001)tangent.set(1,0,0).projectOnPlane(normal)
    if(tangent.lengthSq()<1e-6)tangent.set(0,0,1)
    tangent.normalize()
    side.crossVectors(normal,tangent)
    const slot=this.slots[this.cursor++%capacity]
    const size=radius*6
    slot.matrix.makeBasis(tangent.multiplyScalar(size*(1+1.55*grazing)),side.multiplyScalar(size),normal)
      .setPosition(point)
    slot.life=6
    return true
  }
  update(dt){
    const {mesh}=this
    const fade=mesh.geometry.attributes.fadeSeed
    mesh.count=0
    for(let i=0;i<capacity;i++){
      const s=this.slots[i]
      if(s.life<=0)continue
      s.life-=dt
      if(s.life<=0)continue
      fade.setXY(mesh.count,clamp(s.life*.65),i*.618034)
      mesh.setMatrixAt(mesh.count++,s.matrix)
    }
    mesh.visible=mesh.count>0
    if(mesh.visible)mesh.instanceMatrix.needsUpdate=fade.needsUpdate=true
  }
}
