import * as T from 'three'
import { v, clamp, damp, lerp, turn, random, smooth } from './math.js'
import {CUT_TIME,cutAcross} from './combat.js'
import {RELEASE} from './capture.js'
import {contactShadow,lit} from './lighting.js'
import {turbulence} from './particles.js'

const navy=0x182b41, ink=0x111b2d, blue=0x2c4c63, leather=0x663822, seam=0xba7442,
      gold=0xffb31b, yellow=0xffd63c, linen=0xe3d6b7, iron=0x435563, steel=0xa9bdc2,
      brass=0xdd9a43, skin=0xe9a16e
const materials=new Map()
function mat(c){
  if(!materials.has(c)) materials.set(c,new T.MeshLambertMaterial({color:c,flatShading:true,side:T.DoubleSide}))
  return materials.get(c)
}
// Combine rigid details in joint-local space. Keep movable joints, the
// deforming scarf and the transparent blade trail as independent objects.
function batchSuit(root){
  const suit=lit(new T.MeshLambertMaterial({flatShading:true,vertexColors:true}),'actor')
  function bake(parent){
    const positions=[],colors=[],finish=[],point=v()
    for(const mesh of [...parent.children]){
      if(mesh.isGroup){bake(mesh);continue}
      if(mesh.userData.deforming)continue
      const {index,attributes:{position}}=mesh.geometry
      const color=mesh.material.color,c=color.getHex()
      const metal=[brass,steel,iron,0xc6e7f3,0xf5ffff].includes(c)
      const scatter=c===skin?1:c===yellow||c===gold?.6:0
      mesh.updateMatrix()
      for(let j=0;j<(index||position).count;j++){
        point.fromBufferAttribute(position,index?index.getX(j):j).applyMatrix4(mesh.matrix)
        positions.push(point.x,point.y,point.z)
        colors.push(color.r,color.g,color.b)
        finish.push(scatter,metal?1:0)
      }
      parent.remove(mesh)
    }
    if(!positions.length)return
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(positions,3))
    g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
    g.setAttribute('finish',new T.Float32BufferAttribute(finish,2))
    g.computeVertexNormals()
    const mesh=new T.Mesh(g,suit)
    mesh.receiveShadow=true
    parent.add(mesh)
  }
  bake(root)
}
function place(parent,obj,x=0,y=0,z=0){
  parent.add(obj); obj.position.set(x,y,z);return obj
}
const joint=(p,...a)=>place(p,new T.Group(),...a)
const cube=new T.BoxGeometry(),orb=new T.IcosahedronGeometry(1,1)
function box(p,c,x,y,z,w,h,d,rz=0,rx=0,ry=0){
  const o=place(p,new T.Mesh(cube,mat(c)),x,y,z)
  o.scale.set(w,h,d);o.rotation.set(rx,ry,rz);return o
}
function ball(p,c,x,y,z,w,h,d){
  const o=place(p,new T.Mesh(orb,mat(c)),x,y,z)
  o.scale.set(w,h,d);return o
}
function taper(p,c,x,y,z,top,base,h,depth=1,n=8){
  const o=place(p,new T.Mesh(new T.CylinderGeometry(top,base,h,n),mat(c)),x,y,z)
  o.scale.z=depth;return o
}
function cord(p,c,a,b,r){
  const dir=b.clone().sub(a),mid=a.clone().lerp(b,.5)
  const o=taper(p,c,mid.x,mid.y,mid.z,r,r,dir.length(),1,6)
  o.quaternion.setFromUnitVectors(v(0,1,0),dir.normalize())
  return o
}
function foldTank(pack,held){
  const s=Math.sign(pack.position.x)
  pack.position.x=s*(.311-.026*held)
  pack.rotation.set(lerp(-.175,-Math.PI/2,held),s*.125*(1-held),-s*.12*(1-held))
}
function rig(parent,s,nozzles){
  const p=joint(parent,s*.311,.027,.007)
  foldTank(p,0)
  box(p,ink,0,0,0,.205,.194,.742)
  box(p,steel,0,.081,0,.215,.061,.76)
  box(p,iron,0,-.077,0,.212,.057,.76)
  for(const t of [-1,1])box(p,navy,0,0,.25*t,.227,.233,.052)
  for(let i=0;i<5;i++)box(p,iron,s*.105,.005,.078*i-.135,.03,.085,.035,0,-.23)
  const tank=taper(p,steel,0,.171,.034,.075,.075,.6,1,12)
  tank.rotation.x=Math.PI/2
  for(const u of [-.24,.24]){
    taper(p,iron,0,.171,u,.085,.085,.043).rotation.x=Math.PI/2
    ball(p,steel,0,.171,u*1.34,.074,.074,.06)
  }
  for(const [z,r,color] of [[.373,.104,ink],[.398,.081,brass],[.417,.057,iron],[.445,.04,ink]]){
    taper(p,color,0,-.004,z,r,r,.042,1,12).rotation.x=Math.PI/2
  }
  box(p,brass,.086*s,.025,.316,.059,.082,.092)
  for(const [x,r,c] of [[.116,.132,ink],[.136,.113,steel],[.149,.09,navy],[.158,.045,brass]])
    taper(p,c,s*x,.093,-.21,r,r,.026,1,12).rotation.z=Math.PI/2
  nozzles.push(joint(p,0,-.004,.472))
  return joint(p,s*.174,.093,-.21)
}

// The windup, contact frame and follow-through drive the whole skeleton.
// A hit holds the blade on the contact plane even on a late manual cut.
function swingPhase(cut,rush){
  if(rush)return .14*clamp(rush.age/.08)
  if(!cut)return 1
  return clamp(cut.t ? .36+cut.hitAge/.42 : cut.age/CUT_TIME)
}

// One tapered crescent with a white leading edge, a gold rim and a pair
// of fine trailing filaments. Alpha falls away on both ends of the arc.
function bladeWake(parent,position){
  const count=36,geometry=new T.BufferGeometry(),indices=[],colors=[],uv=[]
  const bands=[
    [0,0x67d9ff,0],[.44,0x83e8ff,.34],[.72,0xf0fcff,.82],[.84,0xffffff,1],
    [.92,0xffe681,1],[1,0xffad19,0],
    [1.13,0xffce44,0],[1.16,0xfff5ae,.95],[1.19,0xffd850,0],
    [1.35,0xffffff,0],[1.37,0xffffff,.72],[1.39,0xffffff,0]
  ]
  const stride=bands.length
  const vertices=new T.BufferAttribute(new Float32Array((count+1)*stride*3),3)
  vertices.setUsage(T.DynamicDrawUsage)
  for(let i=0;i<=count;i++)for(let j=0;j<stride;j++){
    const [,color,alpha]=bands[j]
    const {r,g,b}=new T.Color(color)
    colors.push(r,g,b,alpha*Math.min(1,i/9))
    uv.push(i/count,bands[j][0])
    if(i===count||j===stride-1)continue
    const k=i*stride+j
    indices.push(k,k+1,k+stride,k+1,k+stride,k+stride+1)
  }
  geometry.setIndex(indices)
  geometry.setAttribute('position',vertices)
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,4))
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  const material=new T.ShaderMaterial({
    uniforms:{phase:{value:0},noiseMap:{value:turbulence()}},
    vertexColors:true,side:T.DoubleSide,transparent:true,depthWrite:false,
    vertexShader:`
      varying vec4 tint;
      varying vec2 st;
      void main(){
        tint=color;
        st=uv;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      uniform float phase;
      uniform sampler2D noiseMap;
      varying vec4 tint;
      varying vec2 st;
      void main(){
        vec2 flow=vec2(st.x*.41-phase*.7,st.y*1.35);
        vec3 n=texture2D(noiseMap,flow).rgb;
        float fringe=smoothstep(.12,.76,n.r*.6+n.b*.4);
        float hot=exp(-145.*pow(abs(st.y-.84),2.));
        float streak=mix(.31,1.24,fringe);
        float alpha=tint.a*clamp((.91-phase)*3.8,0.,1.)*smoothstep(.1,.26,phase);
        vec3 light=sqrt(tint.rgb)*(.71+.58*streak)+vec3(.62,.84,1.)*hot;
        gl_FragColor=vec4(light,alpha*mix(streak,1.,hot));
      }`
  })
  material.forceSinglePass=true
  const mesh=place(parent,new T.Mesh(geometry,material),...position)
  mesh.userData.deforming=true
  mesh.frustumCulled=false
  mesh.renderOrder=7
  return {mesh,vertices,bands,count}
}

function sword(shoulder,elbow){
  const wrist=joint(elbow,0,-.319,0)
  taper(wrist,leather,0,.025,0,.032,.032,.36)
  taper(wrist,brass,0,.206,0,.049,.043,.064)
  box(wrist,brass,0,-.125,0,.29,.055,.085)
  box(wrist,ink,0,-.166,0,.095,.042,.066)
  const blade=taper(wrist,0xc6e7f3,0,-.83,0,.071,.046,1.31,.45,4)
  blade.rotation.y=Math.PI*.25
  box(wrist,0xf5ffff,.043,-.83,0,.018,1.29,.022,-.014)
  taper(wrist,0xf5ffff,0,-1.554,0,.047,0,.15,.5,4)
  const {mesh:wake,vertices,bands,count}=bladeWake(shoulder.parent,shoulder.position)
  const rot=new T.Quaternion(),target=new T.Quaternion()
  const along=v(),across=v(),axis=v(),down=v(0,-1,0),point=v()
  return (enabled,cut,phase)=>{
    wrist.visible=enabled
    wake.visible=enabled&&phase>.1&&phase<.91
    wrist.rotation.set(-1.57,0,.65)
    if(!enabled||phase>=1)return
    const u=clamp((phase-.1)/.52),sweep=u*u*(3-2*u)
    const weight=clamp((1-phase)*3.1)*clamp(phase*9)
    along.copy(cut.direction)
    if(cut.point){
      shoulder.getWorldPosition(point)
      point.subVectors(cut.point,point).normalize()
      along.lerp(point,clamp(1-cut.hitAge*8)).normalize()
    }
    cutAcross(along,cut.style,across)
    shoulder.parent.getWorldQuaternion(rot).invert()
    along.applyQuaternion(rot)
    across.applyQuaternion(rot)
    for(let i=wake.visible?0:count;i<=count;i++){
      const r=i/count,a=(sweep-.5-Math.min(sweep,.76)*(1-r))*3.56
      axis.copy(along).multiplyScalar(Math.cos(a)).addScaledVector(across,Math.sin(a))
      const width=(cut.point ? .93 : .7)*Math.sin(r*Math.PI)
      for(let j=0;j<bands.length;j++){
        const radius=2.25+(bands[j][0]-.73)*width
        vertices.setXYZ(i*bands.length+j,axis.x*radius,axis.y*radius,axis.z*radius)
      }
    }
    vertices.needsUpdate=true
    wake.material.uniforms.phase.value=phase
    shoulder.quaternion.slerp(target.setFromUnitVectors(down,axis),weight)
    elbow.rotation.x*=1-weight
    wrist.rotation.set(-1.57*(1-weight),0,.65*(1-weight))
  }
}

function streamer(p,small){
  const n=18
  const g=new T.BufferGeometry()
  const attr=new T.BufferAttribute(new Float32Array(3*(n+1)*2),3)
  g.setAttribute('position',attr)
  const idx=[]
  for(let i=0;i<n*2;i+=2)idx.push(i,i+1,i+2,i+2,i+1,i+3)
  g.setIndex(idx)
  const finish=new Float32Array(2*attr.count)
  for(let i=0;i<finish.length;i+=2)finish[i]=.94
  g.setAttribute('finish',new T.BufferAttribute(finish,2))
  const silk=lit(new T.MeshLambertMaterial({color:small?0xe88a17:0xffbf19,side:T.DoubleSide}),'actor')
  const cloth=place(p,new T.Mesh(g,silk),.095,.638,.146)
  cloth.receiveShadow=true
  cloth.userData.deforming=true
  cloth.frustumCulled=false
  return (time,flying,speed,rest=0)=>{
    const length=(small?.94:1.53)+speed*.003
    for(let i=0;i<=n;i++){
      const u=i/n
      const a=6*u-3.4*time+(small?.6:0),shape=Math.sin(u*3.7+time*1.6)
      for(let j=0;j<2;j++){
        const t=u-(i===n&&j?.045:0)
        attr.setXYZ(i*2+j,
          length*t*(1-.83*flying)+u*(.06*Math.sin(a)+.057*shape),
          (small?-.055:.024)+t*(small?-.29:-.017)+.115*Math.sin(a)*u+.067*shape*u-(j-.5)*(small?.081:.14)*(1-.25*u)-flying*u*.39,
          lerp((.21+.99*flying)*t*length+.13*Math.sin(1.24*a)*t+(j-.5)*.135*Math.sin(4*u-time*2),
            .15*t,rest))
      }
    }
    attr.needsUpdate=true
    g.computeVertexNormals()
  }
}

export class Pilot {
  legs=[]
  arms=[]
  ports=[]
  nozzles=[]
  ribbons=[]
  speed=0
  flight=0
  slide=0
  grip=0
  yaw=0
  constructor(scene){
    this.root=joint(scene)
    this.pivot=joint(this.root,0,.94,0)
    const hips=this.hips=joint(this.pivot)
    const chest=this.chest=joint(hips)
    const head=this.head=joint(chest,0,.665,0)
    ball(hips,navy,0,.015,0,.23,.16,.164)
    // Fitted flying jacket and short tails.
    taper(chest,navy,0,.35,0,.285,.18,.534,.67)
    taper(chest,blue,0,.545,0,.18,.284,.135,.67)
    taper(chest,navy,0,.112,0,.201,.289,.262,.72)
    taper(chest,leather,0,.142,0,.223,.228,.099,.78)
    taper(chest,brass,0,.185,0,.229,.23,.019,.78)
    box(chest,brass,0,.145,.173,.103,.062,.018)
    box(chest,leather,0,.145,.188,.071,.037,.012)
    for(const s of [-1,1]){
      box(chest,leather,.183*s,.376,.109,.058,.432,.053,-.168*s)
      box(chest,seam,.179*s,.343,.141,.061,.076,.018,-.168*s)
      box(chest,brass,.179*s,.345,.156,.048,.044,.012,-.168*s)
      box(chest,navy,.179*s,.345,.164,.032,.023,.01,-.168*s)
      // The same three-feather device as the wordmark.
      for(let i=0;i<3;i++)box(chest,i===0?yellow:0xf8f1d2,s*(.07-i*.012),.46-i*.052,.192-i*.006,.127-i*.022,.032,.015,.55*s)
    }
    for(const s of [-1,1]){
      const hip=joint(hips,.129*s,0,0)
      const knee=joint(hip,0,-.425,0)
      this.legs.push({hip,knee,s})
      taper(hip,linen,0,-.224,0,.117,.086,.43,1.07)
      ball(hip,linen,0,-.397,0,.091,.098,.102)
      taper(hip,leather,0,-.187,0,.121,.117,.057,1.05).rotation.z=.12*s
      taper(hip,leather,0,-.307,0,.108,.107,.043,1.07)
      box(hip,leather,.047*s,-.234,.095,.038,.371,.022,-.095*s)
      box(hip,brass,.052*s,-.31,.109,.053,.046,.014)
      taper(knee,0x452c2a,0,-.214,0,.096,.073,.382,1.08)
      taper(knee,leather,0,-.09,0,.108,.095,.067,1.08)
      taper(knee,leather,0,-.337,0,.089,.087,.05,1.14)
      box(knee,seam,.044*s,-.201,.078,.022,.248,.018)
      ball(knee,0x412926,0,-.405,-.049,.096,.099,.185)
      box(knee,ink,0,-.475,-.044,.165,.04,.298)
      this.ports.push(rig(hips,s,this.nozzles))
      const shoulder=joint(chest,.257*s,.512,0)
      const elbow=joint(shoulder,0,-.303,0)
      this.arms.push({shoulder,elbow,s,x:0,z:0})
      ball(shoulder,blue,0,-.04,0,.119,.147,.122)
      taper(shoulder,navy,0,-.18,0,.107,.079,.245)
      taper(shoulder,seam,0,-.152,0,.11,.104,.037)
      taper(shoulder,leather,0,-.187,0,.103,.1,.044)
      ball(elbow,navy,0,-.01,0,.079,.083,.079)
      taper(elbow,leather,0,-.148,0,.08,.062,.244)
      for(const y of [-.068,-.246])taper(elbow,iron,0,y,0,.085,.081,.04)
      ball(elbow,ink,0,-.319,0,.072,.101,.078)
      cord(elbow,steel,v(0,-.292,.064),v(0,-.354,-.103),.019)
      if(s===1)this.sword=sword(shoulder,elbow)
    }
    // Sculpted hair, wind-swept locks and a long, two-layer scarf.
    taper(head,skin,0,.014,0,.117,.107,.18)
    ball(head,skin,0,.181,-.035,.165,.207,.164)
    ball(head,0x2b2026,0,.242,.006,.208,.215,.21)
    for(const s of [-1,1]){
      ball(head,skin,.158*s,.159,-.024,.033,.057,.032)
      box(head,ink,.084*s,.185,-.176,.056,.016,.022,.1*s)
    }
    const r=random(56)
    for(let i=0;i<24;i++){
      const theta=i*2.4
      const y=.12+r()*.24,rad=.142-(y-.24)**2
      const tuft=taper(head,[0x2d212c,0x382427,0x241c26,0x482e2b][i%4],rad*Math.sin(theta),y,rad*Math.cos(theta),
        .002,.086+r()*.03,.142+r()*.115,.84,5)
      tuft.rotation.set(.8*Math.cos(theta)+.55,theta*.014,(y<.211?2.78:.29)-.96*Math.sin(theta))
    }
    for(let i=0;i<3;i++){
      const collar=taper(chest,[0xd57417,gold,yellow][i],0,.594+i*.04,0,.205,.225,.087,.93,10)
      collar.rotation.z=(i-1)*.139
    }
    ball(chest,gold,.111,.641,.147,.099,.083,.08)
    this.ribbons=[streamer(chest,true),streamer(chest,false)]
    batchSuit(this.root)
    this.shadow=new T.Mesh(new T.CircleGeometry(.7,20),contactShadow(0x191533))
    scene.add(this.shadow)
  }

  captured({t,age,impact,landing,point,kind,time,world,direct,gripYaw=0,gripPitch=0}){
    const bite=kind==='bite',toss=kind==='throw',side=t.hand
    const recoil=smooth((age-impact+.055)/.055)*(1-smooth((age-impact)/.11))
    const limp=smooth((age-impact-.03)/.32)
    const flail=(1-limp)*(1-recoil)*Math.sin(age*19)
    const tumble=toss?clamp((age-RELEASE)/(landing-RELEASE)):0
    const rest=smooth((tumble-.65)/.35)
    const held=direct?0:smooth(age/.21)*(1-(bite?smooth((age-1.01)/.16):smooth(tumble/.4)))
    // The belt canisters swing down beside the legs as the hand closes.
    for(const port of this.ports)foldTank(port.parent,bite?smooth(age/.21):held)
    this.root.visible=true
    const floor=world.floor(point),gap=point.y-floor
    this.shadow.visible=gap<5&&gap>=0
    if(this.shadow.visible){
      this.shadow.position.set(point.x,floor+(floor===0?.145:.032),point.z)
      this.shadow.rotation.set(-Math.PI/2,t.yaw,0,'YXZ')
      this.shadow.scale.set(1.25+1.1*tumble,1,1)
      this.shadow.material.opacity=.42/(1+gap)
    }
    this.sword(false)
    this.root.position.copy(point).y-=.94
    this.root.rotation.y=t.yaw+Math.PI+side*.55*rest
    this.pivot.position.y=.94
    const tip=direct?smooth(age/impact*1.48):smooth((age-.87)/.25)
    this.pivot.rotation.set(-gripPitch-tumble*Math.PI*1.5,gripYaw,side*(bite?-1.52*tip+.26*limp:
      toss?-.46*Math.sin(age*4)*(1-tumble)+1.57*tumble:.14*flail+.32*limp),'XZY')
    this.hips.rotation.set(.14*flail+.17*recoil,0,0)
    // The belt stays pinned. The head and arms fall a little later than
    // the torso, with the legs hanging over the other side of the jaw.
    const sag=smooth((age-impact-.08)/.38)
    this.chest.rotation.set(lerp(-.12+.31*recoil-(.49-.27*held)*limp,.21,rest),.19*flail,bite?-side*.88*limp:0)
    this.head.rotation.set(lerp(.4+.23*recoil-.98*sag,-.27,rest),side*.38,bite?-side*.42*sag:0)
    for(const {shoulder,elbow,s} of this.arms){
      const spread=s*(1.98+.39*s*flail+.22*recoil-1.67*sag+held*(.37+1.23*sag))+(bite?side*1.75*sag:0)
      shoulder.rotation.set(lerp(.36+s*.48*flail,-.67,rest),0,lerp(spread,.75*s,rest))
      elbow.rotation.x=lerp(.18+.65*(1-sag),-.24,rest)
    }
    for(const {hip,knee,s} of this.legs){
      hip.rotation.set(lerp(.27*(1-limp)+s*.66*flail,-.39+.045*s,rest),0,s*(.38-.22*limp)+(bite?side*.42*limp:0))
      knee.rotation.x=lerp(-.16-(1-limp)*(.65+s*.47*flail),-.06,rest)
      hip.rotation.x*=1-.88*held
      hip.rotation.z*=1-.84*held
      knee.rotation.x*=1-.78*held
    }
    for(const ribbon of this.ribbons)ribbon(time+age,1-limp,25*tumble*(1-rest),rest)
  }

  update(f,t,dt,intro,combat){
    for(const port of this.ports)foldTank(port.parent,0)
    const sp=f.velocity.length(), feet=f.pos
    const dash=combat?.dash,cut=dash||combat?.slash
    const phase=swingPhase(combat?.slash,dash)
    this.root.position.copy(feet)
    const wall=f.wallHook
    const moving=Math.hypot(f.velocity.x,f.velocity.z)>3
    const cutting=phase<.74&&(dash||cut.boosted)
    const facing=cutting?Math.atan2(-cut.direction.x,-cut.direction.z):
      wall?Math.atan2(wall.normal.x,wall.normal.z):moving?Math.atan2(-f.velocity.x,-f.velocity.z):f.yaw
    this.yaw=intro?.52:turn(this.yaw,facing,cutting?32:11,dt)
    this.root.rotation.y=this.yaw
    this.flight=damp(this.flight,f.grounded?0:1,11,dt)
    this.speed=damp(this.speed,sp,9,dt)
    const slide=this.slide=damp(this.slide,f.slideBrake?1:0,22,dt)
    const grip=this.grip=damp(this.grip,wall?1:0,22,dt)
    const fly=this.flight*(1-grip)*(1-slide),run=clamp(this.speed/8)*(1-this.flight)*(1-slide)
    const swing=f.settings.flow?f.flow.tension*fly:0
    const kick=swing*clamp(1-Math.abs(f.velocity.y)/10)
    const leap=f.leap.pulse*(1-grip)*(1-slide)
    const lean=fly*clamp(.31+this.speed*.014-f.velocity.y*.018-swing*.19,.12,1.31)
    // Rotate the skeleton about the belt, leaving camera and physics level.
    const trick=f.settings.tricks&&!intro&&!wall&&!f.grounded&&!cutting&&f.trick
    const progress=trick?.kind?clamp(trick.age/trick.duration):0
    const turnAngle=2*Math.PI*progress*progress*(3-2*progress)
    const tuck=Math.sin(Math.PI*progress)**2
    const flip=trick?.kind==='front'||trick?.kind==='back'
    const angle=trick?.kind==='front'||trick?.kind==='left'?-turnAngle:turnAngle
    this.pivot.rotation.set(flip?angle:0,flip?0:angle,0,'XYZ')
    this.pivot.position.y=.94+.009*Math.sin(t*2.5)+fly*.07+run*.047*Math.sin(2*f.runCycle)-f.landing*.18-.34*slide
    this.hips.rotation.set(-lean*.71+.22*slide-.09*grip,0,-f.bank*fly*.55-.12*slide)
    this.chest.rotation.x=-.09-lean*.25-run*.26-f.landing*.34
    const wind=clamp(phase*8)*clamp((1-phase)*3.3)
    const twist=wind*Math.cos(clamp((phase-.14)/.44)*Math.PI)*(cut?.style===1?-1:1)
    this.hips.rotation.y=.32*twist
    this.hips.rotation.z+=.25*twist
    this.chest.rotation.y=.76*twist
    this.chest.rotation.z=(cut?.style===0 ? .1 : .36)*twist
    this.chest.rotation.x-=.2*wind+(flip?.48:.12)*tuck
    this.head.rotation.x=.06+lean*.46-f.pitch*.35
    this.head.rotation.y=intro?-.21+.084*Math.sin(.82*t):clamp(Math.sin(f.yaw-this.yaw),-.7,.7)
    for(const {hip,knee,s} of this.legs){
      const stride=Math.sin(f.runCycle)*s
      hip.rotation.set(.11+.12*s+run*.78*stride+fly*(.38*s-.05),-.08*s,s*(.151+.062*fly))
      knee.rotation.x=-.173+run*Math.min(0,stride)*.86-fly*(.79-.162*s)-f.landing*.38
      hip.rotation.x+=slide*(s>0?.6:1.15)+grip*(.82+.06*s)
      hip.rotation.x+=kick*(s>0?.48:.28)+leap*(s>0?.96:-.4)
      hip.rotation.x+=fly*twist*s*.54
      knee.rotation.x-=fly*wind*(s>0?.54:.17)
      knee.rotation.x+=kick*.39+leap*(s>0?-.61:.48)
      hip.rotation.x+=tuck*(flip?1.42:s>0?.86:.12)
      knee.rotation.x-=tuck*(flip?1.1:.48)
      knee.rotation.x-=slide*(s>0?.18:1.58)+grip*(1.05+.24*s)
    }
    for(const arm of this.arms){
      const {shoulder,elbow,s}=arm
      const aim=f.hooks[s===1?1:0].active
      arm.z=damp(arm.z,s*(.299+fly*(aim?.55:.36)),11,dt)
      const drive=aim?0:leap*(s>0?-.65:1.65)
      arm.x=damp(arm.x,-.18-run*.62*s*Math.sin(f.runCycle)+fly*(aim?1.05:-.4)+grip*1.84+slide*s*.84+drive,12,dt)
      shoulder.rotation.set(arm.x+tuck*(flip?.95:.3),0,arm.z*(1-.64*tuck))
      elbow.rotation.x=.513+run*.55+fly*.148+grip*.77+leap*.45
      if(s<0){
        shoulder.rotation.z-=wind*.75
        shoulder.rotation.x+=twist*1.1
      }
    }
    this.sword(f.settings.titans,cut,phase)
    for(const ribbon of this.ribbons)ribbon(t,fly,this.speed)
    const floor=f.world.floor(feet)
    const gap=Math.max(0,feet.y-floor)
    this.shadow.visible=gap<9
    this.shadow.material.opacity=.58/(1+.8*gap)
    this.shadow.position.set(feet.x,floor+(floor===0||intro?.145:.032),feet.z)
    this.shadow.rotation.x=-Math.PI*.5
    this.shadow.scale.set(1.25,1,1)
  }
}
