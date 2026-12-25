import * as T from 'three'
import {damp,smooth,v} from './math.js'
import {HookBursts} from './impact.js'

const forward=v(0,0,1),up=v(0,1,0),right=v(1,0,0)
const socket=.65,turn=2*Math.PI

// Local +Z points into the surface. Build a single faceted mesh with a
// sliding collar and three folding flukes. Both reels share the geometry.
function grapnel(){
  const steel=0xbcd7e3,edge=0xf1fbff,iron=0x34485e,ink=0x121e2c,brass=0xffb435
  const positions=[],deployed=[],colors=[],tint=new T.Color()
  function triangle(a,b,c,color){
    tint.setHex(color)
    for(const [x,y,z,dx=x,dy=y,dz=z] of [a,b,c]){
      positions.push(x,y,z)
      deployed.push(dx,dy,dz)
      colors.push(tint.r,tint.g,tint.b)
    }
  }
  function band(a,b,color){
    for(let i=0;i<a.length;i++){
      const j=(i+1)%a.length,c=Array.isArray(color)?color[i]:color
      triangle(a[i],a[j],b[j],c)
      triangle(a[i],b[j],b[i],c)
    }
  }
  let last
  for(const [z,r,color,slide=0] of [
    [-socket,0],[-socket,.047,ink],[-.60,.071,steel],[-.55,.071,iron],
    [-.54,.083,brass],[-.50,.083,brass],[-.48,.058,ink],[-.36,.058,steel],
    [-.34,.099,iron,.045],[-.29,.099,brass,.045],[-.27,.079,edge,.045],
    [-.20,.079,iron],[-.17,.115,ink],[-.13,.115,brass],[0,0,steel]
  ]){
    const ring=Array.from({length:10},(_,i)=>{
      const x=r*Math.cos(i*turn/10),y=r*Math.sin(i*turn/10)
      return [x,y,z,x,y,z+slide]
    })
    if(last)band(last,ring,color)
    last=ring
  }
  for(let i=0;i<3;i++){
    const angle=turn*i/3+Math.PI/2,c=Math.cos(angle),s=Math.sin(angle)
    last=null
    // Each blade has a raised spine, a bright bevel and a recurved point.
    // Give the open and folded poses matching cross sections.
    for(const [r,z,openR,openZ,w,d] of [
      [.055,-.2,.055,-.2,.042,.028],[.128,-.26,.22,-.145,.065,.045],
      [.155,-.36,.31,-.23,.058,.044],[.151,-.46,.33,-.355,.041,.033],
      [.119,-.555,.247,-.49,0,0]
    ]){
      const ring=[[d,0],[0,w],[-d,0],[0,-w]].map(([dr,a])=>[
        (r+dr)*c-a*s,(r+dr)*s+a*c,z,(openR+dr)*c-a*s,(openR+dr)*s+a*c,openZ
      ])
      if(last)band(ring,last,[steel,iron,edge,iron])
      last=ring
    }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  g.morphAttributes.position=[new T.Float32BufferAttribute(deployed,3)]
  g.computeVertexNormals()
  return new T.Mesh(g,new T.MeshPhongMaterial({vertexColors:true,flatShading:true,
    shininess:45,specular:0x97b3c8,side:T.DoubleSide}))
}

// Flight's wall normal is intentionally zero on roofs and bridge undersides.
function surfaceNormal(h,out){
  if(h.normal.lengthSq())return out.copy(h.normal)
  if(!h.roof)return out.set(0,-1,0)
  const b=h.object,x=h.tip.x-b.x,z=h.tip.z-b.z
  out.copy(up)
  if(b.axis===0||b.axis===2&&Math.abs(x)>=Math.abs(z))out.x=Math.sign(x)*b.slope
  else out.z=Math.sign(z)*b.slope
  return out.normalize()
}

const samples=128
function cable(){
  // Screen-facing strip with a dark rim. Interpolate distance along the
  // cable so that the glints move toward the winch as it takes up line.
  const g=new T.BufferGeometry(),indices=[]
  for(let i=0;i<samples+1;i++){
    const k=i*2
    indices.push(k,k+1,k+2,k+2,k+1,k+3)
  }
  g.setIndex(indices)
  for(const [name,size] of [['position',3],['uv',2]]){
    g.setAttribute(name,new T.BufferAttribute(new Float32Array((samples+2)*2*size),size).setUsage(T.DynamicDrawUsage))
  }
  const mesh=new T.Mesh(g,new T.ShaderMaterial({
    uniforms:{phase:{value:0},power:{value:0}},
    side:T.DoubleSide,
    vertexShader:`
      varying vec2 st;
      void main(){
        st=uv;
        gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 st;
      uniform float phase,power;
      void main(){
        float s=st.y+phase;
        float braid=cos(s*30.+st.x*2.3)*(1.-smoothstep(.03,.12,fwidth(s)));
        float light=1.-smoothstep(.02,.68,abs(st.x+.13));
        float glint=pow(.5+.5*cos(s*1.47),9.)*power*(1.-smoothstep(.4,1.5,fwidth(s)));
        vec3 core=vec3(.79,.85,.88)+.12*braid+vec3(.36,.32,.16)*glint;
        vec3 rim=vec3(.045,.09,.15)+glint*vec3(.23,.38,.47);
        gl_FragColor=vec4(mix(rim,core,light),1.);
      }`
  }))
  mesh.frustumCulled=false
  return mesh
}

class Reel {
  line=cable()
  port=v()
  axis=v()
  across=v()
  vertical=v()
  eye=v()
  tangent=v()
  offset=v()
  localNormal=v()
  rotation=new T.Quaternion()
  points=Array.from({length:samples+2},()=>v())
  phase=0
  constructor(scene,head){
    this.head=head
    scene.add(head,this.line)
    this.hide()
  }
  hide(){
    this.head.visible=this.line.visible=false
    this.head.morphTargetInfluences[0]=this.phase=0
  }
  normal(h,out){
    if(!h.node)return surfaceNormal(h,out)
    return out.copy(this.localNormal).applyQuaternion(h.node.getWorldQuaternion(this.rotation))
  }
  update(h,port,cam,dt,motion,winch){
    if(!h.active&&!h.returning){this.hide();return}
    const {head,line,axis,across,vertical,points}=this
    const start=port.getWorldPosition(this.port)
    const bend=h.rope.edge&&h.rope.bend
    const span=axis.subVectors(h.tip,bend||start).length()
    head.visible=line.visible=true
    head.position.copy(h.tip)
    if(h.caught)this.normal(h,axis).negate()
    else if(span>1e-5)axis.divideScalar(span)
    else axis.copy(h.launchDir)
    head.quaternion.setFromUnitVectors(forward,axis)
    // Keep the jaws legible down the street, but never extend the shank
    // beyond a short final leg as the hook comes around a corner.
    const scale=Math.min(1+smooth((cam.position.distanceTo(h.tip)-9)/70)*.85,span*.85/socket)
    head.scale.setScalar(scale)
    const jaws=head.morphTargetInfluences
    jaws[0]=damp(jaws[0],h.caught?1:h.returning?0:.32,h.caught?64:48,dt)
    const end=points[samples+1].copy(h.tip).addScaledVector(axis,-socket*scale)
    const length=axis.subVectors(bend||end,start).length()
    axis.normalize()
    across.crossVectors(axis,Math.abs(axis.y)>.98?right:up).normalize()
    vertical.crossVectors(across,axis)
    const caught=h.caught,back=h.returning
    const wave=motion?(caught?1-smooth((h.age-h.travel)/.18):1):0
    const winding=motion&&winch&&caught
    const speed=back?17:!caught?-13:winding?6:0
    if(motion)this.phase+=dt*speed
    const {phase,power}=line.material.uniforms
    phase.value=this.phase
    power.value=motion&&speed?(back?1:.68):0
    // Loose turns pay out from the port and collapse as the hook bites.
    // During powered pulls only a tight twist remains beside the spool.
    const reach=Math.min(length,wave?(back?12:19):winding?2.1:0)
    const n=reach?Math.min(samples,Math.max(12,Math.ceil(reach*(back?10:7)))):0
    for(let i=0;i<n;i++){
      const d=reach*i/n
      const loose=wave*(back?.24:.32)*smooth(d/1.7)*(1-smooth(d/reach))
      const tight=winding?.043*smooth(d/.26)*(1-smooth(d/2.1)):0
      const radius=(loose+tight)*smooth((length-d)/1.4)
      const angle=(back?3.05:1.83)*d+this.phase*2.1+.32*Math.sin(d*1.5)
      points[i].copy(start).addScaledVector(axis,d)
        .addScaledVector(across,h.side*radius*Math.cos(angle))
        .addScaledVector(vertical,radius*Math.sin(angle))
    }
    if(!n)points[0].copy(start)
    let last=Math.max(1,n)
    if(bend)points[last++].copy(bend)
    points[last].copy(end)
    this.strip(cam,last)
  }
  strip(cam,last){
    const {points,eye,tangent,offset,line}=this
    const {position,uv}=line.geometry.attributes
    let distance=0
    for(let i=0;i<=last;i++){
      const point=points[i]
      if(i)distance+=point.distanceTo(points[i-1])
      tangent.subVectors(points[Math.min(last,i+1)],points[Math.max(0,i-1)])
      eye.subVectors(cam.position,point)
      // A minimum angular width keeps distant strands readable. The hardware
      // depth test still clips the cable against roofs and moving bodies.
      const width=.007+eye.length()*.00165
      offset.crossVectors(tangent,eye).setLength(width)
      const k=i*2
      position.setXYZ(k,point.x-offset.x,point.y-offset.y,point.z-offset.z)
      position.setXYZ(k+1,point.x+offset.x,point.y+offset.y,point.z+offset.z)
      uv.setXY(k,-1,distance)
      uv.setXY(k+1,1,distance)
    }
    position.needsUpdate=uv.needsUpdate=true
    line.geometry.setDrawRange(0,last*6)
  }
}

export class Grapples {
  normal=v()
  constructor(scene){
    const head=grapnel()
    this.reels=[new Reel(scene,head),new Reel(scene,head.clone())]
    this.bursts=new HookBursts(scene)
  }
  contact(h,releasing){
    const reel=this.reels[h.side<0?0:1]
    // A latched hook turns with the limb even if the pilot swings past it.
    if(h.node&&!releasing)reel.localNormal.copy(h.launchDir).negate()
      .applyQuaternion(h.node.getWorldQuaternion(reel.rotation).invert())
    this.bursts.start(h.tip,reel.normal(h,this.normal),releasing)
  }
  reset(){
    for(const reel of this.reels)reel.hide()
    this.bursts.reset()
  }
  update(f,pilot,cam,dt){
    if(f.combat?.defeated){this.reset();return}
    const {motion,pull}=f.settings
    for(let i=0;i<this.reels.length;i++){
      const h=f.hooks[i]
      const winch=pull>0&&!h.swing&&!h.pinned&&!f.diving
      this.reels[i].update(h,pilot.ports[i],cam,dt,motion,winch)
    }
    this.bursts.update(dt,motion)
  }
}
