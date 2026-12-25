import * as T from 'three'
import {clamp,random,v} from './math.js'
import {dataMap,noiseField} from './relief.js'
import {sun} from './lighting.js'
import {waterways} from './bellwater.js'

const channelWidth=2.9,channelLength=32

export const waterLevel=.119
export function pools(heights){
  const list=[]
  for(let i=-5;i<=5;i++)for(const s of [-1,1]){
    if(i===2)continue // the launch building straddles the avenue
    list.push({x:4.82*s,z:i*44,w:channelWidth,d:channelLength})
  }
  if(heights)list.push({x:89.5,z:-19,w:34,d:34,round:true})
  return list.concat(waterways)
}

// Pack a periodic Voronoi caustic network alongside two displacement fields.
// Refract two moving layers past one another instead of computing cells per pixel.
export function rippleMap(){
  const n=256,count=10,rand=random(815)
  const points=Array.from({length:count*count},()=>[.12+.76*rand(),.12+.76*rand()])
  const noise=noiseField(n,151,[[6,.64],[14,.25],[32,.16],[64,.08]])
  const data=new Uint8Array(n*n*4)
  for(let i=0;i<n*n;i++){
    const a=noise[i],b=noise[(i+11381)%(n*n)]
    const x=i%n*count/n+.28*a,y=Math.floor(i/n)*count/n+.28*b
    let first=9,second=9
    for(let j=Math.floor(y)-1;j<=Math.floor(y)+1;j++)for(let k=Math.floor(x)-1;k<=Math.floor(x)+1;k++){
      const [dx,dy]=points[(j+count)%count*count+(k+count)%count]
      const d=(k+dx-x)**2+(j+dy-y)**2
      if(d<first){second=first;first=d}
      else if(d<second)second=d
    }
    data[4*i]=128+118*a
    data[4*i+1]=128+118*b
    data[4*i+2]=255*clamp(1-6*(Math.sqrt(second)-Math.sqrt(first)))**2
    data[4*i+3]=255
  }
  return dataMap(data,n)
}

const vertexShader=`
  attribute vec4 border;
  uniform mat4 mirrorMatrix;
  varying vec4 projected;
  varying vec3 world;
  varying vec4 basin;
  void main(){
    world=position;
    basin=border;
    projected=mirrorMatrix*vec4(world,1.);
    gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
  }`
const fragmentShader=`
  uniform sampler2D ripples,reflection,pano;
  uniform vec3 sunDirection;
  uniform float time,mirrorStrength;
  varying vec4 projected;
  varying vec3 world;
  varying vec4 basin;
  void main(){
    vec3 toEye=cameraPosition-world;
    float dist=length(toEye);
    vec3 eye=toEye/dist;
    vec3 a=texture2D(ripples,world.xz*.18+time*vec2(.026,.012)).rgb;
    vec3 b=texture2D(ripples,world.zx*.24+time*vec2(-.023,.017)).rgb;
    vec2 slope=a.xy+b.yx-1.;
    vec3 n=normalize(vec3(.14*slope.x,1.,.14*slope.y));
    vec3 r=reflect(-eye,n);
    vec2 skyUV=vec2(.5+atan(r.x,-r.z)*.15915494,max(.004,asin(clamp(r.y,-1.,1.))*.63661977));
    vec3 sky=texture2D(pano,skyUV).rgb;
    vec2 screen=projected.xy/max(.001,projected.w)*.5+.5;
    vec2 jitter=slope*.015;
    vec3 image=texture2D(reflection,screen+jitter).rgb;
    float fresnel=pow(1.-clamp(dot(n,eye),0.,1.),4.);
    float shine=pow(clamp(dot(r,sunDirection),0.,1.),580.);
    vec3 reflected=mix(sky,image,mirrorStrength);
    // Travertine border with a thin brass inlay and a shaded inner lip.
    float edge=basin.w<0.?basin.z-length(basin.xy):min(basin.z-abs(basin.x),basin.w-abs(basin.y));
    float band=smoothstep(.12,.15,edge)-smoothstep(.19,.22,edge);
    vec3 coping=mix(vec3(.18,.125,.11),vec3(.81,.41,.075),band);
    float caustic=(a.b+b.b+3.*a.b*b.b)*smoothstep(.5,1.4,edge);
    vec3 bed=vec3(.012,.115,.137)+vec3(.13,.35,.28)*caustic;
    vec3 color=mix(bed,reflected*vec3(.78,.95,1.),.42+.54*fresnel);
    color+=vec3(6.,3.9,1.7)*shine;
    color*=.55+.45*smoothstep(.35,.8,edge);
    color=mix(coping,color,smoothstep(.32,.35,edge));
    color=mix(color,vec3(.44,.65,.73),1.-exp(-.003*dist));
    gl_FragColor=vec4(color,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`

// Reflect this camera about the water, including its roll. Reversing the
// local up axis restores handedness. Project from the same matrix we render.
export function reflectCamera(cam,mirror,matrix){
  mirror.matrixWorld.copy(cam.matrixWorld)
  const e=mirror.matrixWorld.elements
  e[1]*=-1;e[9]*=-1;e[13]=2*waterLevel-e[13]
  e[4]*=-1;e[6]*=-1
  mirror.matrixWorld.decompose(mirror.position,mirror.quaternion,mirror.scale)
  mirror.updateMatrixWorld()
  mirror.projectionMatrix.copy(cam.projectionMatrix)
  matrix.multiplyMatrices(mirror.projectionMatrix,mirror.matrixWorldInverse)
}

export function makeWater(sky,giants){
  const mirror=new T.PerspectiveCamera(),matrix=new T.Matrix4(),frustum=new T.Frustum()
  const mirrorSky=sky.clone()
  const uniforms={
    pano:sky.material.uniforms.pano,ripples:{value:rippleMap()},time:{value:0},
    mirrorMatrix:{value:matrix},reflection:{value:null},mirrorStrength:{value:0},
    sunDirection:{value:sun}
  }
  const material=new T.ShaderMaterial({vertexShader,fragmentShader,uniforms})
  const bodies=new T.Group(),tint=new T.MeshBasicMaterial({color:0xbbbdcc})
  // Reuse the posed instance buffers, including the animated joint bands.
  const proxies=giants.map(giant=>{
    const group=new T.Group()
    for(const {mesh} of giant.batches){
      const copy=new T.InstancedMesh(mesh.geometry,tint,mesh.count)
      copy.frustumCulled=false
      copy.instanceMatrix=mesh.instanceMatrix
      group.add(copy)
    }
    bodies.add(group)
    return group
  })
  let target
  function setSize(size){
    if(size===(target?.width??0))return
    target?.dispose()
    target=size?new T.WebGLRenderTarget(size,Math.round(size*.625)):null
    uniforms.reflection.value=target?.texture??null
  }
  function district(group,heights){
    const scene=new T.Scene()
    scene.fog=new T.FogExp2(0xadd6ec,.006)
    // No ground, shadows, props or recursive water in the reflected pass.
    for(const child of group.children){
      if(!child.userData.reflect)continue
      const {geometry,material}=child
      const base=new T.MeshBasicMaterial({map:material.map,vertexColors:true,color:0xb7bcc7})
      scene.add(new T.Mesh(geometry,base))
    }
    const positions=[],coords=[],indices=[],bounds=[]
    for(const {x,z,w,d,round} of pools(heights)){
      const offset=positions.length/3
      const segments=round?72:4
      positions.push(x,waterLevel,z)
      coords.push(0,0,w/2,round?-1:d/2)
      for(let j=0;j<segments;j++){
        const angle=j*2*Math.PI/segments
        const dx=round?Math.cos(angle):j===0||j===3?1:-1
        const dz=round?-Math.sin(angle):j<2?-1:1
        positions.push(x+w/2*dx,waterLevel,z+d/2*dz)
        coords.push(dx*w/2,dz*d/2,w/2,round?-1:d/2)
        indices.push(offset,offset+1+j,offset+1+(j+1)%segments)
      }
      bounds.push(new T.Box3(v(x-w/2,waterLevel,z-d/2),v(x+w/2,waterLevel,z+d/2)))
    }
    const geo=new T.BufferGeometry()
    geo.setAttribute('position',new T.Float32BufferAttribute(positions,3))
    geo.setAttribute('border',new T.Float32BufferAttribute(coords,4))
    geo.setIndex(indices)
    const water=new T.Mesh(geo,material)
    group.add(water)
    return {scene,bounds,water}
  }
  function draw(renderer,cam,area,time){
    uniforms.time.value=time
    frustum.setFromProjectionMatrix(matrix.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse))
    let nearest=Infinity
    for(const box of area.bounds)if(frustum.intersectsBox(box))nearest=Math.min(nearest,box.distanceToPoint(cam.position))
    area.water.visible=nearest<220
    uniforms.mirrorStrength.value=target?clamp((85-nearest)/28):0
    if(!uniforms.mirrorStrength.value)return
    reflectCamera(cam,mirror,matrix)
    mirrorSky.position.copy(mirror.position)
    if(bodies.parent!==area.scene)area.scene.add(mirrorSky,bodies)
    for(let i=0;i<giants.length;i++){
      const {group,shadow,batches}=giants[i],proxy=proxies[i]
      proxy.visible=group.visible&&shadow.visible&&shadow.position.distanceToSquared(cam.position)<95**2
      if(proxy.visible)for(let j=0;j<batches.length;j++)proxy.children[j].instanceColor=batches[j].mesh.instanceColor
    }
    const previous=renderer.getRenderTarget()
    renderer.setRenderTarget(target)
    try{renderer.render(area.scene,mirror)}
    finally{renderer.setRenderTarget(previous)}
  }
  return {draw,district,setSize}
}
