import * as T from 'three'
import {dataMap,noiseField} from './relief.js'
import {clamp,v} from './math.js'

// A single repeating turbulence field serves the plume, refraction, spray
// and vapor shaders. The blue channel carries finer detail for ragged edges.
let field
export function turbulence(){
  if(!field){
    const n=128,bytes=new Uint8Array(n*n*4)
    const noise=noiseField(n,861,[[5,.59],[12,.29],[27,.17],[56,.09]])
    const fine=noiseField(n,783,[[14,.62],[32,.32],[64,.17]])
    for(let i=0;i<n*n;i++){
      bytes[4*i]=255*clamp(.5+noise[i]*.83)
      bytes[4*i+1]=255*clamp(.5+noise[(i+4514)%(n*n)]*.83)
      bytes[4*i+2]=255*clamp(.5+fine[i]*.86)
      bytes[4*i+3]=255
    }
    field=dataMap(bytes,n)
  }
  return field
}

// Pool depth-tested, camera-facing particles. Each instance carries its
// origin, radius, age and seed. Never allocate a new mesh during a burst.
export class Mist {
  cursor=0
  constructor(scene,capacity,blood=false){
    this.particles=Array.from({length:capacity},()=>({pos:v(),vel:v(),life:0,age:0}))
    const geometry=new T.InstancedBufferGeometry().copy(new T.PlaneGeometry())
    const centers=new T.InstancedBufferAttribute(new Float32Array(4*capacity),4)
    const params=new T.InstancedBufferAttribute(new Float32Array(2*capacity),2)
    geometry.setAttribute('centerSize',centers.setUsage(T.DynamicDrawUsage))
    geometry.setAttribute('ageSeed',params.setUsage(T.DynamicDrawUsage))
    const material=new T.ShaderMaterial({
      uniforms:{noiseMap:{value:turbulence()}},
      defines:blood?{RED_MIST:1}:{},
      depthWrite:false,transparent:true,
      vertexShader:`
        attribute vec4 centerSize;
        attribute vec2 ageSeed;
        varying vec2 st;
        varying vec2 phase;
        varying float fade;
        void main(){
          vec4 center=viewMatrix*vec4(centerSize.xyz,1.);
          float angle=ageSeed.y*38.+(ageSeed.y-.5)*ageSeed.x*3.;
          vec2 rot=vec2(cos(angle),sin(angle));
          vec2 corner=mat2(rot,vec2(-rot.y,rot.x))*position.xy;
          center.xy+=corner*centerSize.w;
          fade=smoothstep(.85,2.6,-center.z);
          phase=ageSeed;
          st=position.xy;
          gl_Position=projectionMatrix*center;
        }`,
      fragmentShader:`
        uniform sampler2D noiseMap;
        varying vec2 st;
        varying vec2 phase;
        varying float fade;
        void main(){
          vec2 p=st*.69+phase.y;
          vec3 noise=texture2D(noiseMap,p+phase.x*vec2(.06,-.22)).rgb;
          float swirl=texture2D(noiseMap,p*.72+.17*noise.rg).g;
          float density=smoothstep(.05,.57, .69*noise.r+.42*swirl+.13*noise.b-1.93*dot(st,st)-.19*phase.x);
          float alpha=fade*density*(1.-smoothstep(.105,.25,dot(st,st)))*pow(1.-phase.x,1.6);
          #ifdef RED_MIST
            vec3 color=mix(vec3(.22,.003,.027),vec3(.81,.035,.046),noise.r);
            alpha*=.59;
          #else
            vec3 color=mix(vec3(.47,.68,.84),vec3(1.,.99,.92),noise.g);
            alpha*=.49;
          #endif
          gl_FragColor=vec4(color,alpha);
        }`
    })
    this.mesh=new T.Mesh(geometry,material)
    this.mesh.frustumCulled=false
    this.mesh.visible=false
    this.mesh.renderOrder=blood?5:22
    scene.add(this.mesh)
  }
  add(origin,velocity,size,life,seed,age=0){
    const p=this.particles[this.cursor++%this.particles.length]
    p.pos.copy(origin)
    p.vel.copy(velocity)
    p.size=size;p.life=life;p.age=age;p.seed=seed
  }
  clear(){
    for(const p of this.particles)p.life=0
    this.mesh.visible=false
    this.cursor=0
  }
  update(dt){
    const g=this.mesh.geometry,{centerSize,ageSeed}=g.attributes
    let count=0
    for(const p of this.particles){
      if(p.age>=p.life)continue
      p.age+=dt
      if(p.age>=p.life)continue
      const a=p.age/p.life,d=p.age*(1-.45*a)
      centerSize.setXYZW(count,p.pos.x+d*p.vel.x,p.pos.y+d*p.vel.y,p.pos.z+d*p.vel.z,p.size*(.26+1.3*a))
      ageSeed.setXY(count++,a,p.seed)
    }
    this.mesh.visible=count>0
    g.instanceCount=count
    if(count)centerSize.needsUpdate=ageSeed.needsUpdate=true
  }
}
