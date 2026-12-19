import * as T from 'three'
import {clamp,lerp,smooth,v} from './math.js'

const palettes={
  Cinder:{skin:0xc68159,hair:0x3d211c,locks:0x5a3020,cloth:0x932e21,hem:0xf5b568,width:1},
  Slate:{skin:0x95583f,hair:0x211a21,locks:0x302329,cloth:0x273555,hem:0xb9c9d9,width:1.16},
  Ivory:{skin:0xe8ac82,hair:0x9d652d,locks:0xd39443,cloth:0x14605d,hem:0xf9d593,width:.89},
  Bastion:{skin:0x965137,hair:0xced0ca,locks:0xfff4de,cloth:0x432649,hem:0xffbf46,width:1.1}
}

// Horizontal elliptical sections, from the lowest ring to the highest.
// Each section has a height, two radii, and an optional fore/aft offset.
function profile(rows,n=12){
  const pos=[],index=[]
  for(const [y,w,d,z=0] of rows){
    const base=pos.length/3
    for(let i=0;i<n;i++){
      const a=2*Math.PI*i/n
      pos.push(w*Math.sin(a),y,z+d*Math.cos(a))
      if(!base)continue
      const j=base+i,k=base+(i+1)%n
      index.push(j-n,k-n,j,j,k-n,k)
    }
  }
  const last=pos.length/3-n
  for(let i=1;i<n-1;i++)index.push(0,i+1,i,last,last+i,last+i+1)
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  g.setIndex(index)
  g.computeVertexNormals()
  return g
}

const shapes={
  box:new T.BoxGeometry(),round:new T.IcosahedronGeometry(1,1),lock:new T.IcosahedronGeometry(1,0),
  body:profile([
    [-.25,.81,.50],[.4,.96,.56],[.91,.88,.55],[1.53,.98,.60],[2.15,1.25,.68],
    [2.66,1.39,.73],[3,1.45,.60],[3.2,1.25,.5],[3.5,.42,.41],[3.98,.38,.37,.09]
  ],16),
  skull:profile([
    [.32,.37,.36,.11],[.49,.49,.5,.06],[.73,.585,.57,.035],[.94,.62,.57],
    [1.19,.60,.56,-.035],[1.38,.48,.5,-.05],[1.52,.23,.29,-.06]
  ],16),
  thigh:profile([[-2.37,.305,.32],[-2.04,.37,.40],[-1.25,.49,.54,.025],[-.58,.565,.60],[-.15,.52,.50],[.2,.38,.34]]),
  shin:profile([[-2.22,.22,.23],[-1.84,.215,.25],[-1.24,.299,.33,-.04],[-.74,.39,.445,-.079],[-.28,.35,.37],[-.04,.305,.33]]),
  upper:profile([[-1.75,.265,.26],[-1.43,.31,.315],[-1.05,.416,.435],[-.7,.402,.416],[-.38,.46,.48],[.05,.43,.47]]),
  forearm:profile([[-1.56,.195,.207],[-1.3,.22,.245],[-.91,.29,.33],[-.45,.35,.403],[-.17,.335,.324],[0,.26,.27]]),
  band:profile([[-.5,.94,.94],[-.39,1,1],[.39,1,1],[.5,.94,.94]],16),
  wrap:profile([[-.6,1.22,.85],[-.22,1.17,.78],[.21,1.085,.67],[.47,1,.63]],16),
  sash:profile([[-.16,1.09,.70],[.14,1.035,.68]],16),
  // The separate panels overlap the continuous wrap as the legs move.
  flap:profile([[-1.98,.45,.068,.19],[-1.76,.63,.084,.16],[-.97,.71,.12,.09],[-.56,.69,.12,.07],[0,.76,.10,0]],8)
}
function joint(parent,x=0,y=0,z=0){
  const node=new T.Group()
  parent.add(node)
  node.position.set(x,y,z)
  return node
}
const down=v(0,-1,0),aim=v(),waist=v(0,.37,0),tint=new T.Color(),flash=new T.Color(0xffebc3)
const shadowShape=new T.CircleGeometry(1,20)
export const LANDING=.84

// Look for room down the street, leaving space for the legs behind the
// hips. Favor falling forward, then pivot away from nearby facades.
function fallSpace(t,world){
  const h=t.height,origin=t.pos.clone().setY(h*.12),direction=v()
  let best=-Infinity,turn=0,travel=0
  for(let i=0;i<=12;i++){
    const angle=Math.ceil(i/2)*(i%2?1:-1)*Math.PI/12
    direction.set(Math.sin(t.yaw+angle),0,Math.cos(t.yaw+angle))
    const front=world.cast(origin,direction,h*.77,null,h*.13)/h
    const rear=world.cast(origin,direction.negate(),h*.75,null,h*.13)/h
    const shift=clamp(front-.53,-.22,.24)
    const score=Math.min(.53,front-shift)+Math.min(.53,rear+shift)-Math.abs(angle)*.05
    if(score>best){
      best=score
      turn=angle
      travel=shift*10
    }
    if(score>=1.06)break
  }
  return {turn,travel}
}

// The local figure is ten units high and faces +Z. All joints sharing a
// geometry are rendered in one batch, including the face and moving fingers.
// Keep a single skeleton for the simulation and the instanced renderer.
// Hooks attach to the same articulated parts the player can see.
const probe=new T.Mesh(),caster=new T.Raycaster(),hits=[],center=v()
const bounds=new T.Sphere(),triangle=new T.Triangle(),closest=v()
export class TitanBody {
  root=new T.Group()
  limbs=[]
  joints=[]
  panels=[]
  nape=v()
  back=v()
  up=v()
  constructor(kind){
    const parts=this.parts={}
    function piece(parent,shape,color,x=0,y=0,z=0,w=1,h=1,d=1,roll=0,pitch=0){
      const node=joint(parent,x,y,z)
      node.scale.set(w,h,d)
      node.rotation.set(pitch,0,roll)
      node.matrixAutoUpdate=false
      const list=parts[shape]??=[]
      list.push({node,color:new T.Color(color)})
      return node
    }
    const ball=(parent,c,...args)=>piece(parent,'round',c,...args)
    const {skin,hair,locks,cloth,hem,width}=palettes[kind]
    const shade=new T.Color(skin).multiplyScalar(.76),blush=new T.Color(skin).multiplyScalar(.91)
    const fold=new T.Color(cloth).multiplyScalar(.53)
    const hips=this.hips=joint(this.root,0,4.89,0)
    const spine=this.spine=joint(hips)
    const head=this.head=joint(spine,0,3.5,.15)
    const jaw=this.jaw=joint(head,0,.54,.06)
    this.neck=piece(spine,'body',skin,0,0,0,width,1,width)
    piece(head,'skull',skin)
    // Projecting nose, cheekbones and an articulated chin under a snarl.
    ball(head,skin,0,.758,.578,.119,.22,.128)
    ball(head,blush,0,.637,.653,.153,.091,.129)
    this.mouth=ball(head,0x461c1c,0,.426,.493,.372,.146,.117)
    ball(jaw,blush,0,-.185,.216,.478,.277,.348)
    ball(jaw,skin,0,-.281,.417,.327,.161,.144)
    for(let i=-3;i<=3;i++){
      const z=.608-.009*i*i
      piece(head,'box',0xffeed0,i*.087,.474,z,.082,.087,.04)
      piece(jaw,'box',0xfbe5bf,i*.082,-.162,z-.064,.079,.061,.033)
    }
    for(const s of [-1,1]){
      ball(head,blush,s*.595,.711,-.013,.117,.206,.122)
      ball(head,shade,s*.65,.728,.053,.047,.107,.058)
      ball(head,skin,s*.353,.657,.395,.215,.181,.133)
      ball(head,shade,s*.263,.858,.502,.233,.136,.092,.17*s)
      ball(head,0xfff5e5,s*.252,.852,.548,.177,.099,.073,.2*s)
      ball(head,0x302127,s*.227,.845,.609,.057,.08,.025)
      ball(head,0xffffff,s*.212,.869,.631,.014,.018,.01)
      ball(head,skin,s*.23,1.015,.482,.316,.139,.138,.28*s)
      ball(head,hair,s*.253,.994,.598,.269,.058,.044,.31*s)
      ball(head,shade,s*.075,.592,.723,.047,.022,.026)
      // Clavicles, chest, obliques and shoulder blades follow the torso.
      ball(spine,skin,s*.704*width,2.685,.551*width,.723*width,.415,.248*width,s*.055)
      ball(spine,skin,s*.762*width,3.143,.31*width,.755*width,.134,.171,-s*.04)
      ball(spine,blush,s*.842*width,1.667,.123,.232*width,.756,.415,-s*.244)
      ball(spine,skin,s*.714*width,2.659,-.474*width,.655*width,.667,.251,s*.32)
      for(let i=0;i<3;i++)ball(spine,skin,s*.331*width,2.013-.421*i,(.486-.033*i)*width,.393*width,.298,.169*width)
    }
    ball(spine,shade,0,.938,.566*width,.055,.077,.033)
    // Bastion's silver crest leaves the back of the neck exposed.
    if(kind==='Bastion'){
      ball(head,hair,0,1.29,-.09,.67,.39,.61)
      for(let i=-3;i<=3;i++){
        const edge=Math.abs(i)/3
        piece(head,'lock',i%2?hair:locks,i*.165,1.53-edge*.2,-.11,
          .23,.34,.84-edge*.22,-.23*i,.43)
      }
      for(const s of [-1,1]){
        ball(head,hair,s*.547,1.08,-.13,.136,.298,.342)
        ball(head,hem,s*.622,.547,.025,.091,.12,.091)
      }
    }else if(kind==='Slate'){
      ball(head,hair,0,1.321,-.108,.614,.3,.569)
      for(const s of [-1,1]){
        ball(head,hair,s*.501,.485,.164,.072,.295,.202,s*-.36)
        ball(jaw,hair,s*.293,-.215,.315,.229,.187,.247)
        ball(head,hair,s*.164,.55,.577,.215,.064,.044,-s*.115)
      }
      ball(jaw,hair,0,-.366,.355,.406,.209,.239)
    }else{
      const tied=kind==='Cinder'
      ball(head,hair,0,1.26,-.12,.689,.474,.669)
      ball(head,hair,0,.916,-.37,.636,.596,.389)
      for(let i=0;i<18;i++){
        const a=2*Math.PI*i/18,front=Math.cos(a),side=Math.sin(a)
        const lock=piece(head,'lock',i%3?hair:locks,side*.566,1.128+.262*front-.053*Math.cos(i*7),front*.546-.062,
          .207,.299+.118*Math.sin(i*2)**2,.223,tied?-.17*side:.31,-.35)
        lock.rotation.y=a
      }
      if(tied){
        ball(head,locks,0,1.451,-.646,.39,.367,.397)
        ball(head,hair,0,.779,-.75,.367,.663,.321,.06,-.33)
      }else{
        for(let i=-2;i<=2;i++)ball(head,i%2?hair:locks,i*.195,1.325,.42,.184,.33,.171,-.65,-.24)
      }
    }

    // A woven wrap and two loose panels, tied at one hip.
    const belt=joint(hips)
    belt.scale.set(Math.max(1,width*.98),1,Math.max(1,width))
    piece(belt,'wrap',fold)
    piece(belt,'sash',cloth,0,.278,0,1,1.45,1,-.063)
    piece(belt,'sash',hem,0,.345,0,1.019,.24,1.037,.031)
    ball(belt,cloth,.83,.182,.524,.253,.212,.21)
    for(const s of [-1,1]){
      const panel=joint(belt,0,.23,.718*s)
      panel.rotation.y=s>0?0:Math.PI
      this.panels.push({panel,s})
      piece(panel,'flap',cloth)
      piece(panel,'box',hem,0,-1.686,.245,1.172,.071,.029)
      piece(panel,'box',hem,0,-1.402,.259,.204,.204,.029,Math.PI/4)
      piece(panel,'box',fold,0,-1.402,.28,.108,.108,.021,Math.PI/4)
      piece(belt,'box',cloth,.94+.108*s,-.186,.623,.15,.743,.109,s*.26,-.27)

      const thigh=joint(hips,s*.585),knee=joint(thigh,0,-2.36),ankle=joint(knee,0,-2.19)
      piece(thigh,'thigh',skin,0,0,0,width,1,width)
      ball(thigh,skin,s*.163,-1.225,.181,.348*width,.877,.383*width,s*.075)
      ball(knee,skin,0,0,0,.352*width,.406,.35*width)
      ball(knee,blush,0,.055,.265,.249,.286,.155)
      piece(knee,'shin',skin,0,0,0,width,1,width)
      ball(ankle,skin,0,-.073,.186,.346,.256,.59,0,.136)
      ball(ankle,blush,0,-.122,-.045,.306,.226,.301)
      for(let i=0;i<5;i++)ball(ankle,skin,(i-2)*s*.135,-.238,.834-i*.049,.095-i*.006,.114,.188-i*.014)

      const arm=joint(spine,s*1.451*width,2.963),elbow=joint(arm,0,-1.75),palm=joint(elbow,0,-1.585)
      piece(arm,'upper',skin,0,0,0,width,1,width)
      ball(arm,skin,0,-.052,0,.538*width,.554,.563*width)
      ball(arm,skin,0,-.971,.185,.353*width,.607,.31*width)
      ball(elbow,blush,0,.023,-.042,.302*width,.33,.302*width)
      piece(elbow,'forearm',skin,0,0,0,width,1,width)
      ball(palm,skin,0,-.166,0,.31,.388,.203)
      ball(palm,skin,-s*.277,-.267,.104,.121,.258,.132,-s*.413)
      const fingers=joint(palm,0,-.372,.041)
      for(let i=0;i<4;i++)ball(fingers,skin,(i-1.5)*.135,-.162,0,.081,.252-.034*Math.abs(1-i),.096,(i-1.5)*.072)
      const limb={s,thigh,knee,ankle,arm,elbow,palm,fingers}
      this.limbs.push(limb)
      if(kind==='Bastion'){
        // Each band is attached to the same hinge as its strike point.
        for(const [part,node,r] of [['knee',knee,.39],['elbow',elbow,.34]]){
          const size=r*width
          piece(node,'band',fold,0,0,0,size,.28,size)
          piece(node,'band',hem,0,0,0,size*1.03,.15,size*1.03)
          const mark={part,s,node,point:v(),radius:size*1.03,cut:false,trim:parts.band.at(-1).color}
          this.joints.push(mark)
          if(part==='elbow')limb.elbowMark=mark
        }
      }
    }
    this.capsule(head,0,.53,1.17,.62)
    this.capsule(spine,0,0,3.52,.62*width)
    for(const {s,thigh,knee,arm,elbow} of this.limbs){
      this.capsule(spine,s*.48*width,0,2.92,.61*width)
      this.capsule(spine,s*.94*width,2.32,2.97,.52*width)
      this.capsule(thigh,0,0,-2.36,.5*width)
      this.capsule(knee,0,0,-2.2,.36*width)
      this.capsule(arm,0,0,-1.75,.46*width)
      this.capsule(elbow,0,0,-1.75,.34*width)
    }
    this.mouth.matrixAutoUpdate=true
    for(const {panel} of this.panels)panel.matrixAutoUpdate=true
    for(const list of Object.values(parts))for(const {node} of list)node.updateMatrix()
  }

  // Only test meshes along an actual sight ray, never camera or rope casts.
  cast(t,origin,dir,limit,hit){
    caster.set(origin,dir)
    center.copy(t.pos).y+=t.height*.5
    if(caster.ray.distanceSqToPoint(center)>(t.height*.8)**2)return limit
    this.root.updateMatrixWorld()
    for(const [shape,list] of Object.entries(this.parts)){
      probe.geometry=shapes[shape]
      for(const {node} of list){
        probe.matrixWorld.copy(node.matrixWorld)
        caster.far=limit
        hits.length=0
        probe.raycast(caster,hits)
        for(const result of hits)if(result.distance<limit){
          limit=result.distance
          hit.object=t
          hit.node=node
        }
      }
    }
    return limit
  }

  // A line on a shoulder can pull the pilot into the chest or an arm
  // before the hook itself is within reach. Only test nearby parts.
  contact(point,radius,normal){
    if(point.distanceToSquared(this.hips.getWorldPosition(center))>(this.root.scale.x*8)**2)return false
    this.root.updateMatrixWorld()
    let touched=false
    for(const [shape,list] of Object.entries(this.parts)){
      const g=shapes[shape],vertices=g.attributes.position
      if(!g.boundingSphere)g.computeBoundingSphere()
      for(const {node} of list){
        const m=node.matrixWorld
        if(bounds.copy(g.boundingSphere).applyMatrix4(m).distanceToPoint(point)>radius)continue
        const count=g.index?g.index.count:vertices.count
        for(let i=0;i<count;i+=3){
          if(g.index)triangle.setFromAttributeAndIndices(vertices,g.index.getX(i),g.index.getX(i+1),g.index.getX(i+2))
          else triangle.setFromAttributeAndIndices(vertices,i,i+1,i+2)
          triangle.a.applyMatrix4(m)
          triangle.b.applyMatrix4(m)
          triangle.c.applyMatrix4(m)
          triangle.closestPointToPoint(point,closest)
          const gap=point.distanceTo(closest)
          if(gap>radius)continue
          radius=gap
          triangle.getNormal(normal)
          touched=true
        }
      }
    }
    return touched
  }

  // Capsule axes follow the same joints as the visible body. Several
  // overlapping columns preserve shoulder width without a huge chest radius.
  colliders=[]
  capsule(node,x,y,end,r,z=0){
    this.colliders.push({node,from:v(x,y,z),to:v(x,end,z),r,a:v(),b:v()})
  }

  updateColliders(){
    this.root.updateMatrixWorld()
    for(const c of this.colliders){
      c.a.copy(c.from).applyMatrix4(c.node.matrixWorld)
      c.b.copy(c.to).applyMatrix4(c.node.matrixWorld)
    }
  }

  startFall(t,world){
    const joints=[this.spine,this.head,this.jaw,...this.panels.map(p=>p.panel)]
    for(const {thigh,knee,ankle,arm,elbow,fingers} of this.limbs){
      joints.push(thigh,knee,ankle,arm,elbow,fingers)
    }
    const height=this.hips.position.y
    this.fall={...fallSpace(t,world),height,low:clamp((4.68-height)/2.2),waist:this.spine.position.clone(),
      joints:joints.map(node=>({node,rotation:node.quaternion.clone(),length:node.scale.y}))}
  }

  collapse(t){
    // Preserve the actual stride or reaching pose at the cut. Buckle at
    // the knees, pitch forward, then settle with the cheek on the street.
    const d=t.fall,{turn,travel,height,low,waist,joints}=this.fall
    // A Titan caught reaching down is already partway to the ground.
    const blend=smooth(d/.32),kneel=lerp(low,1,smooth((d-.1)/.43))
    const bounce=Math.sin(Math.PI*clamp((d-LANDING)/(1-LANDING)))
    const drop=clamp((d-.45)/(LANDING-.45))**2-.035*bounce
    const tilt=.30*kneel*blend+(Math.PI/2-.30)*drop
    const width=Math.max(1,this.neck.scale.x)
    const thighAngle=-.4*kneel+(1.804-.37*(width-1))*drop,shinAngle=1.58*kneel+.035*drop
    const foot=2.65*kneel+.05*drop
    const ankleY=Math.max(.35+.23*kneel,1.08*Math.sin(foot)+.13*Math.cos(foot))
    const y=ankleY+2.19*Math.cos(shinAngle)+2.36*Math.cos(thighAngle)
    this.root.rotation.y=t.yaw+turn*smooth(d/.74)
    this.hips.position.set(0,lerp(height,y,blend),travel*(.55*kneel*blend+.45*drop))
    this.hips.rotation.x=tilt
    this.spine.position.copy(waist).multiplyScalar(1-blend)
    this.spine.rotation.set((.12+.48*kneel+.35*low)*(1-drop),0,.05*t.hand*(1-drop))
    this.head.rotation.set(.25-(.28-.6*(width-1))*drop,t.hand*1.18*drop,0)
    this.jaw.rotation.x=.06
    for(const {panel,s} of this.panels){
      panel.rotation.set(s>0?.115:-.05,s>0?0:Math.PI,0)
    }
    for(const {s,thigh,knee,ankle,arm,elbow,fingers} of this.limbs){
      thigh.rotation.set(thighAngle-tilt,0,s*(s===t.hand?.14:.055))
      knee.rotation.x=shinAngle-thighAngle
      ankle.rotation.x=foot-shinAngle
      arm.rotation.set(-.12*width-.52*kneel*(1-drop),0,s*(s===t.hand?.51:.28))
      elbow.rotation.x=-.11-.48*(1-drop)
      fingers.rotation.x=-.16
    }
    for(const {node,rotation,length} of joints){
      if(blend<1)node.quaternion.slerp(rotation,1-blend)
      node.scale.y=lerp(length,1,blend)
    }
    this.updateNeck()
  }

  pose(t,pilot,time){
    const h=t.height,p=t.pos,a=t.attack
    if(t.boss)time*=.35
    const root=this.root
    root.scale.setScalar(h*.1)
    root.position.copy(p)
    root.rotation.y=t.yaw
    const run=clamp(t.speed/t.run)*(t.boss?.27:1),walk=clamp(run*6.9)
    const bob=Math.sin(t.stride),stagger=Math.sin(t.flash/.24*Math.PI)*(t.boss?.22:1)
    const grab=a?.type==='grab',bite=a?.type==='bite'
    const wind=a?clamp(a.age/a.windup):0
    const reach=a?clamp((wind-.35)/.65)*clamp(1-(a.age-a.windup)/a.recovery):0
    const drawBack=Math.sin(wind*Math.PI)
    const low=grab?clamp(1.23-a.aim.y/(h*.58))*reach:0
    const crouch=Math.max(low*1.19,t.bend||0)
    const strideAngle=.39+.23*run
    const extension=4.55*Math.cos(strideAngle*bob*walk)
    this.hips.position.y=.35+extension*Math.cos(crouch)+.09*run+.035*Math.sin(time*2.8)
    const lunge=bite?clamp(1.48-a.aim.y/h,.45,.76):.16
    this.spine.rotation.set(.055+.33*run-stagger*.16-.3*drawBack+low*.91+(grab&&a.aim.y>h*.85?-.14:lunge)*reach,
      -.16*bob*walk+(grab?t.hand*(drawBack*.52-reach*.38):0),.048*bob*walk+stagger*.12)
    this.spine.position.copy(waist).sub(aim.copy(waist).applyQuaternion(this.spine.quaternion))
    const look=t.chasing?clamp(Math.atan2(h*.9-pilot.y,Math.max(3,Math.hypot(pilot.x-p.x,pilot.z-p.z))),-.46,.74):0
    this.head.rotation.x=-this.spine.rotation.x*.75+look*.68+.041*Math.sin(time*2.1)
    const snarl=.035+.136*stagger+(bite?.86*drawBack+.07*reach:.22*run+.43*drawBack)
    this.jaw.rotation.x=snarl*.65
    this.jaw.position.z=.06+snarl*.22
    this.mouth.scale.y=.146+.124*snarl
    this.mouth.position.y=.426-.113*snarl
    for(const {panel,s} of this.panels){
      panel.rotation.x=-.04-.19*walk-.36*Math.abs(bob)*walk-(s>0?crouch*.98:0)
      panel.rotation.z=s*.132*bob*walk+.04*Math.sin(3*time)
    }
    for(const {s,thigh,knee,ankle,arm,elbow,fingers,elbowMark} of this.limbs){
      const stride=bob*s*walk
      const lift=(walk*(.53+.78*run)+.52*t.pivot)*Math.max(0,Math.cos(t.stride)*s)
      thigh.rotation.set(-stride*strideAngle-crouch-.37*lift,0,s*(.106+low*.19))
      knee.rotation.x=2*crouch+lift
      ankle.rotation.x=-thigh.rotation.x-knee.rotation.x
      arm.rotation.set(stride*(.46+.37*run)-.12,0,s*(.18+run*.17+drawBack*.8+stagger*.32))
      elbow.rotation.x=-.16-1.17*run-.88*drawBack
      fingers.rotation.x=-.34-.57*run
      if(elbowMark?.cut){
        arm.rotation.set(.07+.05*bob,0,s*.15)
        arm.scale.y=1
        elbow.rotation.x=-.06
        fingers.rotation.x=-.12
      }else if(grab&&s===t.hand){
        // Aim the reaching arm in shoulder space, including the forward crouch.
        const target=this.spine.worldToLocal(aim.copy(a.aim)).sub(arm.position)
        const length=target.length()
        arm.quaternion.slerp(this.reachRotation.setFromUnitVectors(down,target.normalize()),reach)
        elbow.rotation.x=lerp(elbow.rotation.x,0,reach)
        arm.scale.y=lerp(1,clamp(length/3.65,.7,1.42),reach)
        fingers.rotation.x=wind<1?-.12:-1.36
      }else arm.scale.y=1
    }
    this.updateNeck()
    if(this.joints.length){
      this.updateColliders()
      for(const mark of this.joints)mark.point.setFromMatrixPosition(mark.node.matrixWorld)
    }
  }

  updateNeck(){
    // The back edge of the neck profile, just below the hairline.
    this.neck.updateWorldMatrix(true,false)
    const m=this.neck.matrixWorld
    this.nape.set(0,3.61,-.38).applyMatrix4(m)
    this.back.set(0,0,-1).transformDirection(m)
    this.up.set(0,1,0).transformDirection(m)
  }
  reachRotation=new T.Quaternion()
}

export class TitanView {
  batches=[]
  constructor(scene,t){
    this.group=new T.Group()
    scene.add(this.group)
    const material=this.material=new T.MeshLambertMaterial({flatShading:true})
    for(const [shape,list] of Object.entries(t.body.parts)){
      const mesh=new T.InstancedMesh(shapes[shape],material,list.length)
      mesh.frustumCulled=false
      mesh.receiveShadow=true
      this.group.add(mesh)
      this.batches.push({mesh,shape})
    }
    this.shadow=new T.Mesh(shadowShape,new T.MeshBasicMaterial({color:0x201a2e,transparent:true,depthWrite:false}))
    this.shadow.rotation.x=-Math.PI/2
    this.group.add(this.shadow)
  }

  update(t,cam,pilot,enabled,capturing=false){
    const h=t.height,p=t.pos,d=t.fall
    const visible=enabled&&p.distanceToSquared(cam.position)<260**2
    this.shadow.visible=visible
    for(const {mesh} of this.batches)mesh.visible=visible
    if(!visible)return
    const scale=t.body.root.scale.x
    const spread=smooth((d-.22)/.62)
    const base=t.body.hips.getWorldPosition(this.shadow.position).setY(.135)
    this.shadow.rotation.set(-Math.PI/2,t.body.root.rotation.y,0,'YXZ')
    this.shadow.scale.set(2*scale,(1.54+3.35*spread)*scale,1)
    this.shadow.material.opacity=.32-.11*spread
    // Let the pilot stay visible if the camera passes through a giant.
    const view=aim.subVectors(cam.position,pilot)
    const u=clamp(((base.x-pilot.x)*view.x+(base.z-pilot.z)*view.z)/Math.max(.001,view.x**2+view.z**2))
    // A Titan directly ahead of the pilot can be within the fade radius
    // at blade contact. Fade only when it lies toward the camera.
    const occluded=!capturing&&u>0&&pilot.y+view.y*u<h*(1-.79*spread)&&Math.hypot(base.x-pilot.x-u*view.x,base.z-pilot.z-u*view.z)<h*.14
    this.material.transparent=occluded
    this.material.opacity=occluded?.19:1
    this.material.depthWrite=!occluded
    // A settled body keeps its instance buffers until the next round.
    if(this.resting===t)return
    this.resting=d===1?t:null
    t.body.root.updateMatrixWorld()
    for(const {mesh,shape} of this.batches){
      const list=t.body.parts[shape]
      for(let i=0;i<list.length;i++){
        const {node,color}=list[i]
        mesh.setMatrixAt(i,node.matrixWorld)
        mesh.setColorAt(i,tint.copy(color).lerp(flash,.74*(t.flash/.24)**3))
      }
      mesh.instanceMatrix.needsUpdate=true
      mesh.instanceColor.needsUpdate=true
    }
  }
}
