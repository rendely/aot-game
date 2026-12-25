import * as T from 'three'
import { random, v } from './math.js'
import {sun} from './lighting.js'
import {noiseField} from './relief.js'
import {LIMIT,NORTH} from './world.js'

// A painted panorama, shared by the main camera and the pools. Resolve cloud
// turbulence and the distant mountain silhouettes once, at startup.
export function panorama(){
  const r=random(551),W=4096,H=1024
  const can=document.createElement('canvas')
  can.width=W;can.height=H
  const p=can.getContext('2d')
  const band=p.createLinearGradient(0,0,0,H)
  for(const [at,color] of [[0,'#103782'],[.59,'#226bb6'],[.78,'#1c67a5'],[.87,'#4e9ed2'],[.96,'#ffc086'],[1,'#fff0c3']])
    band.addColorStop(at,color)
  p.fillStyle=band;p.fillRect(0,0,W,H)
  const field=noiseField(512,775,[[5,.5],[10,.27],[20,.17],[40,.1],[80,.055],[150,.035]])
  const at=(x,y)=>field[(y&511)*512+(x&511)]
  const sky=p.getImageData(0,368,W,H-368),data=sky.data
  // Warp the cloud banks toward the horizon. Sample the sunward edge for
  // silver linings and leave open sky around the sun.
  for(let y=368;y<H;y++){
    const b=(y-368)*W*4
    const scale=Math.max(0,Math.min(1,(y-490)/380))
    for(let x=0;x<W;x++){
      const i=b+x*4
      const h=(y-368)*1.55
      const warp=at(x*.5,h*.36)*15
      const detail=at(x*1.5+20,h*2)
      const a=x*.375+warp*.4,k=h*.65+warp+42
      const n=at(a,k)+.14*detail
      const edge=at(a+4,k-7)
      const opacity=Math.min(1,Math.max(0,(n-.48+scale*.51)*13))*scale
      const glow=Math.min(1,Math.max(0,.55+(n-edge)*2.65))
      const streak=Math.max(0,at(x*.25,h*3)-.34)*.38
      const mix=Math.min(1,opacity+streak)
      data[i]+=(141+glow*114-data[i])*mix
      data[i+1]+=(150+glow*79-data[i+1])*mix
      data[i+2]+=(178+glow*33-data[i+2])*mix
    }
  }
  p.putImageData(sky,0,368)
  // Overlapping ridges. Snow catches the last direct light, the foothills
  // disappear into the haze behind the walls.
  for(let layer=0;layer<3;layer++){
    for(let x=0;x<W;x++){
      const height=75-21*layer+at(x*.5,73*layer)*55+at(x,38+65*layer)*13+
        9*Math.cos(x*Math.PI/128+layer)+r()*2
      const y=H-height
      p.fillStyle=['#a9b7d2','#758eae','#5a7799'][layer]
      p.fillRect(x,y,1,height)
      const lit=at(x*.5,73*layer)-at(x*.5+5,73*layer)
      if(lit>.01){
        p.fillStyle=layer?'#f7c79e88':'#fff1dd'
        p.fillRect(x,y,1,Math.min(height*.55,lit*150+r()*4))
      }
    }
  }
  const mist=p.createLinearGradient(0,915,0,H)
  mist.addColorStop(0,'#ffe9d300');mist.addColorStop(1,'#ffdfb9b3')
  p.fillStyle=mist;p.fillRect(0,915,W,109)
  const map=new T.CanvasTexture(can)
  map.colorSpace=T.SRGBColorSpace
  map.wrapS=T.RepeatWrapping
  return map
}

export function makeSky(scene,renderer,profile){
  const sky=new T.Mesh(new T.SphereGeometry(650,48,24),new T.ShaderMaterial({
    uniforms:{pano:{value:panorama()},sunDirection:{value:sun}},
    vertexShader:`
      varying vec3 ray;
      void main(){
        ray=position;
        gl_Position=(projectionMatrix*modelViewMatrix*vec4(position,1.)).xyww;
      }`,
    fragmentShader:`
      varying vec3 ray;
      uniform vec3 sunDirection;
      uniform sampler2D pano;
      void main(){
        vec3 d=normalize(ray);
        vec2 uv=vec2(.5+atan(d.x,-d.z)*.15915494,max(.002,asin(d.y)*.63661977));
        vec3 color=texture2D(pano,uv).rgb;
        float mu=max(0.,dot(d,sunDirection));
        float halo=.29*pow(mu,8.)+.65*pow(mu,43.)+1.62*pow(mu,320.);
        color+=vec3(1.,.44,.098)*(halo+2.1*pow(mu,1800.));
        color+=vec3(10.,8.,5.)*smoothstep(.99973,.99979,mu);
        gl_FragColor=vec4(color,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    side:T.BackSide,depthWrite:false
  }))
  sky.renderOrder=1000
  scene.add(sky)
  scene.fog=new T.FogExp2(0xa6c5e1,.004)
  scene.add(new T.HemisphereLight(0xc0dbff,0xe7ad95,1.65))
  const light=new T.DirectionalLight(0xffdb99,4.15)
  // Cover both cities with the same cached shadow pass.
  light.target.position.z=(LIMIT+NORTH)/2
  light.position.copy(sun).multiplyScalar(680).add(light.target.position)
  light.castShadow=true
  Object.assign(light.shadow.camera,{left:-450,right:450,top:214,bottom:-132,near:100,far:1250})
  light.shadow.camera.updateProjectionMatrix()
  light.shadow.bias=-.00009
  light.shadow.normalBias=.14
  scene.add(light,light.target)
  renderer.toneMapping=T.ACESFilmicToneMapping
  renderer.toneMappingExposure=1.05
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=T.PCFSoftShadowMap
  renderer.shadowMap.autoUpdate=false
  function shadows(profile){
    const size=Math.min(profile.shadow,renderer.capabilities.maxTextureSize)
    if(light.shadow.mapSize.x===size)return
    light.shadow.map?.dispose()
    light.shadow.map=null
    light.shadow.mapSize.set(size,Math.floor(size*.6))
    renderer.shadowMap.needsUpdate=true
  }
  shadows(profile)
  const r=random(3426), count=53
  const flock=Array.from({length:count},(_,i)=>i<12?
    [r()*56-31,40+r()*11,8-r()*43,r()*20]:
    [r()*400-200,r()*32+32,r()*430-215,r()*60])
  const attr=new T.BufferAttribute(new Float32Array(count*18),3)
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',attr)
  const birds=new T.Mesh(geo,new T.MeshBasicMaterial({color:0x374758,side:T.DoubleSide}))
  birds.frustumCulled=false
  scene.add(birds)
  function update(t,cam){
    sky.position.copy(cam.position)
    for(let i=0;i<flock.length;i++){
      const [a,b,c,o]=flock[i],ang=t*.17+o
      const x=a+Math.cos(ang)*17,y=b+1.3*Math.sin(ang*2),z=c+Math.sin(ang)*17
      const flap=.52*Math.sin(o+5*t)*(.54+.46*Math.sin(1.5*ang))+.25
      for(let j=0;j<2;j++){
        const s=j?1:-1, k=i*6+j*3
        attr.setXYZ(k,x,y,z)
        attr.setXYZ(k+1,x+.42*s,y+flap*.74+.17,z+.12)
        attr.setXYZ(k+2,x+s*.94,y+flap,z+.32)
      }
    }
    attr.needsUpdate=true
  }
  return {update,sky,shadows}
}
