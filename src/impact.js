import * as T from 'three'
import {cutAcross} from './combat.js'
import {random,v} from './math.js'
import {Mist,turbulence} from './particles.js'

// Bend strips in view space along ballistic paths. The leading droplets
// of the spray share their launch vectors with the liquid sheets.
function trails(scene,count,sparks,hook=false){
  const geometry=new T.InstancedBufferGeometry().copy(new T.PlaneGeometry(2,1,1,12))
  geometry.instanceCount=count
  const launch=new T.InstancedBufferAttribute(new Float32Array(count*4),4)
  geometry.setAttribute('launch',launch)
  const material=new T.ShaderMaterial({
    uniforms:{origin:{value:v()},age:{value:0},noiseMap:{value:turbulence()},release:{value:0}},
    defines:hook?{SPARKS:1,HOOK:1}:sparks?{SPARKS:1}:{},
    transparent:true,depthWrite:false,side:T.DoubleSide,
    blending:sparks?T.AdditiveBlending:T.NormalBlending,
    vertexShader:`
      uniform vec3 origin;
      uniform float age;
      attribute vec4 launch;
      varying vec3 st;
      void main(){
        float seed=fract(float(gl_InstanceID)*.618034);
        float u=uv.y;
        float t=age;
        #ifdef SPARKS
          t=(age+.009)*(1.-1.66*age);
          t=mix(max(0.,t-.026),t,u);
        #else
          t*=mix(age*1.8,1.,u);
        #endif
        vec3 path=origin+launch.xyz*t-vec3(0.,16.*t*t,0.);
        vec4 eye=viewMatrix*vec4(path,1.);
        #ifdef HOOK
          // The first strip faces the camera for a brief flash at the bite.
          if(gl_InstanceID==0){
            eye.xy+=vec2(position.x,position.y*2.)*launch.w;
            st=vec3(position.x,position.y*2.,-1.);
            gl_Position=projectionMatrix*eye;
            return;
          }
        #endif
        vec2 d=(mat3(viewMatrix)*(launch.xyz-vec3(0.,32.*t,0.))).xy;
        vec2 right=vec2(d.y,-d.x)/max(.001,length(d));
        float width=launch.w;
        #ifdef HOOK
          // A spark on the far side of the avenue otherwise falls below a pixel.
          width+=min(.085,max(0.,-eye.z)*.0008);
        #endif
        eye.xy+=right*position.x*width;
        st=vec3(position.x,u,seed);
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader:`
      uniform sampler2D noiseMap;
      uniform float age;
      uniform float release;
      varying vec3 st;
      void main(){
        float u=st.y;
        #ifdef SPARKS
          vec3 tint=st.z<.23?vec3(.22,.8,1.):vec3(1.,.52,.08);
          #ifdef HOOK
            tint=mix(vec3(1.,.46,.055),vec3(.28,.79,1.),release);
            if(st.z<0.){
              float r=dot(st.xy,st.xy);
              float flare=exp(-5.*r)+1.6*exp(-56.*r)+exp(-8.*abs(st.x)-48.*abs(st.y));
              gl_FragColor=vec4(tint,flare*(1.-smoothstep(0.,.105,age)));
              return;
            }
          #endif
          float fade=1.-smoothstep(.028,.15+.13*st.z,age);
          float taper=max(0.,1.-abs(st.x)/(.05+u));
          vec3 color=mix(tint,vec3(1.),u*u);
          gl_FragColor=vec4(color,fade*taper*u*2.);
        #else
          vec3 n=texture2D(noiseMap,st.xy*vec2(.16,.57)+vec2(st.z,st.z-age*1.4)).rgb;
          float fade=smoothstep(.043,.28+.12*st.z,age);
          float x=st.x+.31*(n.r-.5);
          float edge=.7-.5*u+.41*(n.g-.5)-abs(x);
          float a=smoothstep(-.05,.055,edge)*smoothstep(.0,.13,u)*(1.-smoothstep(.88,1.,u));
          a*=smoothstep(fade-.44,fade,.43*n.g+.57*n.b)*(1.-fade);
          vec3 color=mix(vec3(.28,.002,.034),vec3(.86,.02,.045),.4*n.r+.6*u);
          color+=vec3(.55,.19,.12)*exp(-350.*(edge-.08)*(edge-.08))*n.b;
          gl_FragColor=vec4(color,a);
        #endif
      }`
  })
  material.forceSinglePass=true
  const mesh=new T.Mesh(geometry,material)
  mesh.frustumCulled=false
  mesh.visible=false
  mesh.renderOrder=sparks?8:6
  scene.add(mesh)
  return mesh
}

export const SHEETS=6
export class Impact {
  constructor(scene){
    this.sheets=trails(scene,SHEETS,false)
    this.sparks=trails(scene,32,true)
  }
  startSheets(point,drops){
    this.sheets.material.uniforms.origin.value.copy(point)
    const fan=this.sheets.geometry.attributes.launch
    for(let i=0;i<fan.count;i++){
      const {velocity:v,radius}=drops[i]
      fan.setXYZW(i,v.x,v.y,v.z,radius*3.1)
    }
    fan.needsUpdate=true
  }
  start(cut,drops){
    this.startSheets(cut.point,drops)
    this.sparks.material.uniforms.origin.value.copy(cut.point)
    const rng=random(3481+cut.style),streaks=this.sparks.geometry.attributes.launch
    const along=cutAcross(cut.direction,cut.style,v()),cross=v().crossVectors(along,cut.direction)
    const velocity=v()
    for(let i=0;i<streaks.count;i++){
      const angle=(i%2)*Math.PI+(rng()-.5)*(i%3===0?5:1.2)
      velocity.copy(along).multiplyScalar(Math.cos(angle)).addScaledVector(cross,Math.sin(angle))
        .multiplyScalar(8+rng()*25).addScaledVector(cut.normal,1+rng()*8)
      streaks.setXYZW(i,velocity.x,velocity.y,velocity.z,.014+.049*rng())
    }
    streaks.needsUpdate=true
  }
  update(age,sparks){
    this.sheets.visible=age>0&&age<.4
    this.sparks.visible=sparks&&age>=0&&age<.28
    this.sheets.material.uniforms.age.value=this.sparks.material.uniforms.age.value=age
  }
}

// Keep both catches and both releases alive across a quick double tap.
// All positions are copied at the physics event, before the next substep.
export class HookBursts {
  cursor=0
  rng=random(9287)
  across=v()
  along=v()
  velocity=v()
  constructor(scene){
    this.mist=new Mist(scene,32)
    this.pool=Array.from({length:6},()=>trails(scene,15,true,true))
  }
  reset(){
    for(const mesh of this.pool)mesh.visible=false
    this.mist.clear()
    this.cursor=0
  }
  start(point,normal,releasing){
    const {rng,across,along,velocity}=this
    const mesh=this.pool[this.cursor++%this.pool.length]
    const {origin,age,release}=mesh.material.uniforms
    origin.value.copy(point).addScaledVector(normal,.065)
    age.value=0
    release.value=releasing?1:0
    mesh.visible=true
    const {launch}=mesh.geometry.attributes
    const count=releasing?10:launch.count
    mesh.geometry.instanceCount=count
    launch.setXYZW(0,0,0,0,releasing?.92:1.55)
    if(Math.abs(normal.y)>.99)across.set(1,0,0)
    else across.set(normal.z,0,-normal.x).normalize()
    along.crossVectors(normal,across)
    for(let i=1;i<count;i++){
      const angle=(i+rng()*.65)*Math.PI*2/(count-1)
      const spread=releasing?2+rng()*5:5+rng()*12
      velocity.copy(normal).multiplyScalar(releasing?5+rng()*7:2+rng()*5)
        .addScaledVector(across,spread*Math.cos(angle)).addScaledVector(along,spread*Math.sin(angle))
      launch.setXYZW(i,velocity.x,velocity.y,velocity.z,.023+.038*rng())
      if(i<=5)this.mist.add(origin.value,velocity.multiplyScalar(.23),
        (.9+rng())*(releasing?.7:1),.22+.17*rng(),rng())
    }
    launch.needsUpdate=true
  }
  update(dt,motion){
    if(!motion){this.reset();return}
    for(const mesh of this.pool)if(mesh.visible){
      const age=mesh.material.uniforms.age
      age.value+=dt
      mesh.visible=age.value<.28
    }
    this.mist.update(dt)
  }
}
