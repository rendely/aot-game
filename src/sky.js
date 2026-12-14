import * as T from 'three'
import { random, v } from './math.js'

function panorama(){
  const r=random(551), W=4096, H=1024
  const can=document.createElement('canvas')
  can.width=W;can.height=H
  const p=can.getContext('2d')
  const band=p.createLinearGradient(0,0,0,H)
  for(const [at,color] of [[0,'#245eab'],[.49,'#247ec9'],[.76,'#4daee2'],[.86,'#82cbf2'],[.96,'#ffefd7'],[1,'#ffedc4']])
    band.addColorStop(at,color)
  p.fillStyle=band;p.fillRect(0,0,W,H)
  function puff(x,y,w,h,tone){
    p.fillStyle=tone
    p.beginPath();p.ellipse(x,y,w,h,0,0,Math.PI*2);p.fill()
  }
  function cloud(x,y,size){
    const bits=[]
    for(let i=0;i<38;i++){
      const a=r()*2-1
      const radius=(.043+r()*.18)*(1-.6*Math.abs(a))
      bits.push([a,-.16*(1-a*a)*(.22+r())-.2*Math.max(0,1-Math.abs(a+.18)*2),radius])
    }
    p.save();p.translate(x,y);p.scale(size,size)
    for(const [a,b,d] of bits)puff(a,b,d*1.48,d*1.12,'#fffdf0')
    puff(0,-.042,1.05,.071,'#fffdf0')
    for(const [a,b,d] of bits){
      puff(a-.026,b+.043,d*1.31,d,'#f8f8f4')
      if(b>-.18)puff(a-.025,b+.046,d*1.42,d*.88,'#e3eff8')
    }
    puff(-.13,.018,.98,.047,'#e3eff8')
    for(let i=0;i<15;i++)puff(r()*2.2-1.1,.038+r()*.083,r()*.38,.004+r()*.012,'#fff9ee')
    p.restore()
  }
  for(let i=0;i<84;i++){
    const x=r()*W, y=430+r()*505
    if(Math.abs(x-2048)<665&&y>636)continue
    cloud(x,y,45+r()*162)
  }
  for(const ar of [[1480,877,193],[1698,929,145],[1790,865,116],[1935,898,72],[2060,918,118],
    [2422,900,192],[2597,775,159],[2180,833,55],[2070,783,30]]) cloud(...ar)
  for(let i=0;i<225;i++){
    const x=r()*W, y=580+r()*384
    puff(x,y,9+r()*65,.45+r()*1.15,'#fffdf567')
  }
  // Two distant ridgelines, with sunlit facets.
  for(let k=0;k<2;k++){
    const verts=[]
    for(let i=0;i<=256;i++){
      const x=i*16
      const height=49+(1-k)*29+22*Math.sin(i*.32)+17*Math.sin(i*.15+1)+r()*22+7*Math.cos(i*1.87)
      verts.push([x,H-height])
    }
    for(let i=0;i<256;i++){
      const [x,y]=verts[i],[xx,yy]=verts[i+1]
      p.fillStyle=k?'#7daac0':'#a5c8da'
      p.beginPath();p.moveTo(x,y);p.lineTo(xx,yy);p.lineTo(xx,H);p.lineTo(x,H);p.fill()
    }
    for(let i=0;i<256;i++){
      const [x,y]=verts[i],[xx,yy]=verts[i+1]
      if(y>=yy)continue
      p.fillStyle=k?'#97c1cc':'#d6e5e7'
      p.beginPath();p.moveTo(x,y);p.lineTo(xx,yy);p.lineTo(x+25+r()*20,yy+20+r()*41);p.fill()
    }
  }
  const map=new T.CanvasTexture(can)
  map.wrapS=T.RepeatWrapping
  return map
}

export function makeSky(scene,renderer){
  const sunDir=v(.76,.57,-.32).normalize()
  const sky=new T.Mesh(new T.SphereGeometry(650,48,24),new T.ShaderMaterial({
    uniforms:{pano:{value:panorama()}},
    vertexShader:`
      varying vec3 ray;
      void main(){
        ray=position;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec3 ray;
      uniform sampler2D pano;
      void main(){
        vec3 d=normalize(ray);
        vec2 uv=vec2(.5+atan(d.x,-d.z)*.15915494,max(.002,asin(d.y)*.63661977));
        vec3 color=texture2D(pano,uv).rgb;
        float sun=clamp(dot(d,normalize(vec3(.61,.37,-.84))),0.,1.);
        color=mix(color,vec3(1.,.931,.739),pow(sun,9.)*.54);
        color+=vec3(1.,.81,.45)*(.14*pow(sun,35.)+.24*pow(sun,235.)+.72*smoothstep(.99918,.99935,sun));
        gl_FragColor=vec4(color,1.);
      }`,
    side:T.BackSide,depthWrite:false,depthTest:false
  }))
  sky.renderOrder=-1000
  scene.add(sky)
  scene.fog=new T.FogExp2(0xc0dfef,.0036)
  scene.add(new T.HemisphereLight(0xfffaff,0xe7e0fa,1.97))
  const light=new T.DirectionalLight(0xffebc5,2.58)
  light.position.copy(sunDir).multiplyScalar(580)
  light.castShadow=true
  const size=Math.min(4096,renderer.capabilities.maxTextureSize)
  light.shadow.mapSize.set(size,size)
  Object.assign(light.shadow.camera,{left:-370,right:370,top:312,bottom:-312,near:80,far:1090})
  light.shadow.camera.updateProjectionMatrix()
  light.shadow.bias=-.00012
  light.shadow.normalBias=.135
  light.shadow.radius=1.4
  scene.add(light)
  // Bake once. Flags and birds can move without redrawing city shadows.
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=T.PCFShadowMap
  renderer.shadowMap.autoUpdate=false
  renderer.shadowMap.needsUpdate=true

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
  return (t,cam)=>{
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
}
