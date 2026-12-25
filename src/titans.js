import * as T from 'three'
import {shapes,giantSurfaces,flexJaw} from './anatomy.js'
import {contactShadow,lit} from './lighting.js'
import {clamp,lerp,smooth,v} from './math.js'

const palettes={
  Cinder:{skin:0xc68159,hair:0x3d211c,locks:0x5a3020,cloth:0x932e21,hem:0xf5b568,width:1},
  Slate:{skin:0x95583f,hair:0x211a21,locks:0x302329,cloth:0x273555,hem:0xb9c9d9,width:1.16},
  Ivory:{skin:0xe8ac82,hair:0x9d652d,locks:0xd39443,cloth:0x14605d,hem:0xf9d593,width:.89},
  Bastion:{skin:0x965137,hair:0xced0ca,locks:0xfff4de,cloth:0x432649,hem:0xffbf46,width:1.1}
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

// Distance between two heel strikes of the same foot in rig coordinates.
export function strideLength(t){
  return t.boss?4.3:lerp(7.4,10.4,smooth((t.speed/t.run-.145)/.855))
}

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
      list.push({node,color:new T.Color(color),scatter:color===skin||color===shade||color===blush?1:0})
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
    head.scale.x=kind==='Slate'?1.085:kind==='Ivory'?.935:1
    piece(head,'skull',skin)
    // The nose, cheeks, orbital sockets and brow ridge are part of the
    // skull. Eyelids sit over the eye whites, which blink as a unit.
    for(let i=-4;i<=4;i++){
      const z=.545-.0036*i*i,x=.046*i
      const enamel=Math.abs(i)>2?0xbba081:0xecd9c2
      const tooth=piece(head,'tooth',enamel,x,.437+.00092*i*i,z,.023,.056,.014)
      tooth.rotation.y=i*.137
      piece(jaw,'tooth',0xcebda8,x*.94,-.149+.00079*i*i,z-.067,.022,.035,.015).rotation.y=i*.14
    }
    this.eyes=[]
    for(const s of [-1,1]){
      ball(head,blush,s*.545,.754,-.025,.103,.163,.089,s*-.18)
      ball(head,shade,s*.604,.762,.008,.041,.102,.06)
      ball(head,skin,s*.575,.685,.048,.035,.065,.044)
      const socket=joint(head,s*.22,.85,.461)
      socket.rotation.set(0,.365*s,.105*s)
      this.eyes.push(socket)
      ball(socket,0x502c22,0,.006,.003,.127,.046,.049)
      ball(socket,0xc9b8a6,0,0,.017,.115,.038,.044)
      ball(socket,kind==='Ivory'?0x445648:0x502f19,-s*.016,0,.058,.042,.038,.009)
      ball(socket,0x180d0d,-s*.016,.002,.065,.025,.027,.006)
      ball(socket,0xfff9df,.007-s*.016,.016,.069,.008,.009,.003)
      ball(socket,blush,0,-.039,.022,.104,.019,.023)
      ball(socket,shade,0,.042,.031,.115,.015,.024,.09*s)
      ball(head,hair,s*.202,.957,.552,.149,.026,.037,.263*s).rotation.y=s*.488
      ball(head,hair,s*.338,.984,.461,.086,.018,.025,-.18*s).rotation.y=s*.622
      ball(head,0x51291c,s*.068,.619,.649,.029,.011,.019,-.21*s)
    }

    const tied=kind==='Cinder',crest=kind==='Bastion',beard=kind==='Slate'
    ball(head,hair,0,1.248,-.073,.586,.353,.564)
    ball(head,hair,0,.992,-.286,.539,.458,.344)
    // Curve the locks away from the forehead, with finer wisps framing
    // the temples. Leave the strike point below the hairline uncovered.
    for(let i=0;i<30;i++){
      const a=2*Math.PI*i/30,front=Math.cos(a),side=Math.sin(a)
      const length=(beard?.128:.217)+.078*Math.sin(11*i)+.097*(1-front)
      const lock=piece(head,'lock',i%4?hair:locks,side*.512,1.154+.21*front,front*.48-.051,
        .119+.016*Math.cos(i),length,.116,0,0)
      lock.rotation.set(-.36+.17*Math.cos(i),a,(tied?-.54*side-.21:.42)+.33*Math.cos(i*7),'YXZ')
    }
    if(crest){
      for(let i=-7;i<=7;i++){
        piece(head,'lock',i%2?hair:locks,i*.067,1.513-.004*i*i,-.032,
          .105,.282,.618-.003*i*i,-.093*i,.36)
      }
      for(const s of [-1,1])ball(head,hem,s*.576,.576,.013,.046,.069,.046)
    }else if(beard){
      for(let i=-10;i<=10;i++){
        const a=i*.132,c=Math.cos(a)
        piece(jaw,'lock',i%3?hair:locks,.384*Math.sin(a),-.391+.34*(1-c),.079+.353*c,
          .097,.149+.053*c,.104,-a*.278,.117)
      }
      for(const s of [-1,1]){
        ball(head,hair,s*.463,.598,.163,.067,.234,.103,s*-.338)
        for(let i=0;i<7;i++)piece(head,'lock',i%3?hair:locks,s*(.043+.031*i),.524-.003*i,.579-.0014*i*i,
          .039,.046+.005*i,.023,s*.61,-.017).rotation.y=s*.206
      }
    }else if(tied){
      this.tail=joint(head,0,1.377,-.54)
      ball(this.tail,fold,0,0,-.066,.212,.204,.146)
      for(let i=-4;i<=4;i++)
        piece(this.tail,'lock',i%3?hair:locks,i*.046,-.343,-.16-.12*Math.cos(i*2),
          .126,.543+.087*Math.sin(i*6),.136,i*.092,.41)
    }else{
      for(let i=-5;i<=5;i++)piece(head,'lock',i%3?hair:locks,i*.081,1.284,.431-.006*i*i,
        .122,.301+.079*Math.sin(i*5),.108,-.516,-.31)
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
      piece(panel,'box',hem,0,-1.686,.271,1.172,.059,.022)
      piece(panel,'box',hem,0,-1.402,.259,.204,.204,.029,Math.PI/4)
      piece(panel,'box',fold,0,-1.402,.28,.108,.108,.021,Math.PI/4)
      piece(belt,'box',cloth,.94+.108*s,-.186,.623,.15,.743,.109,s*.26,-.27)

      const thigh=joint(hips,s*.585),knee=joint(thigh,0,-2.36),ankle=joint(knee,0,-2.19)
      piece(thigh,'thigh',skin,0,0,0,width,1,width)
      piece(thigh,'breeches',fold,0,0,0,width,1,width)
      piece(knee,'shin',skin,0,0,0,width,1,width)
      piece(ankle,'foot',skin)
      for(let i=0;i<5;i++)ball(ankle,skin,(i-2)*s*.135,-.238,.834-i*.049,.095-i*.006,.114,.188-i*.014)

      const arm=joint(spine,s*1.392*width,2.945),elbow=joint(arm,0,-1.75),palm=joint(elbow,0,-1.585)
      piece(arm,'upper',skin,0,0,0,width,1,width)
      piece(elbow,'forearm',skin,0,0,0,width,1,width)
      ball(palm,skin,0,-.166,0,.31,.388,.203)
      ball(palm,skin,-s*.277,-.267,.104,.121,.258,.132,-s*.413)
      const fingers=joint(palm,0,-.372,.041)
      for(let i=0;i<4;i++){
        const x=(i-1.5)*.136,length=.222-.031*Math.abs(1-i)
        ball(fingers,skin,x,-.117,0,.076,length,.083,x*.27)
        ball(fingers,blush,x*1.1,-length-.119,.035,.068,.126,.068,x*.32,-.46)
      }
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
    for(const {thigh,knee,ankle,arm,elbow,palm,fingers} of this.limbs){
      joints.push(thigh,knee,ankle,arm,elbow,palm,fingers)
    }
    const height=this.hips.position.y
    this.fall={shift:this.hips.position.x,startZ:this.hips.position.z,jawZ:this.jaw.position.z,...fallSpace(t,world),height,low:clamp((4.68-height)/2.2),waist:this.spine.position.clone(),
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
    const y=ankleY+.06*drop+2.19*Math.cos(shinAngle)+2.36*Math.cos(thighAngle)
    this.root.rotation.y=t.yaw+turn*smooth(d/.74)
    this.hips.position.set(this.fall.shift*(1-blend),lerp(height,y,blend),
      this.fall.startZ*(1-blend)+travel*(.55*kneel*blend+.45*drop))
    this.hips.rotation.x=tilt
    this.spine.position.copy(waist).multiplyScalar(1-blend)
    this.spine.rotation.set((.12+.48*kneel+.35*low)*(1-drop),0,.05*t.hand*(1-drop))
    this.head.rotation.set(.25-(.28-.6*(width-1))*drop,t.hand*1.18*drop,0)
    this.jaw.rotation.x=.06
    this.jaw.position.z=lerp(this.fall.jawZ,.06,blend)
    for(const eye of this.eyes)eye.scale.y=1-.96*smooth(d/.47)
    for(const {panel,s} of this.panels){
      panel.rotation.set(s>0?.115:-.05,s>0?0:Math.PI,0)
    }
    for(const {s,thigh,knee,ankle,arm,elbow,palm,fingers} of this.limbs){
      thigh.rotation.set(thighAngle-tilt,0,s*(s===t.hand?.14:.055),'XYZ')
      knee.rotation.x=shinAngle-thighAngle
      ankle.rotation.set(foot-shinAngle,0,0)
      palm.rotation.set(0,0,0)
      arm.rotation.set(-.12*width-.52*kneel*(1-drop),0,s*(s===t.hand?.51:.28))
      elbow.rotation.set(-.11-.48*(1-drop),0,0)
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
    const run=clamp(t.speed/t.run)*(t.boss?.27:1),walk=clamp(t.speed/(t.run*.145))
    const phase=t.stride,bob=Math.sin(phase),weight=-Math.cos(phase)
    const stagger=Math.sin(t.flash/.24*Math.PI)*(t.boss?.22:1)
    const sweep=a?.type==='sweep',grab=a?.type==='grab'||sweep,bite=a?.type==='bite'
    const wind=a?clamp(a.age/a.windup):0
    const release=a?smooth((a.age-a.windup)/a.recovery):0
    const reach=smooth((wind-.31)/.69)*(1-release)
    const drawBack=Math.sin(wind*Math.PI)
    const low=grab?clamp(1.23-a.aim.y/(h*.58))*reach:0
    const crouch=Math.max(low*1.19,t.bend||0)
    const breath=Math.sin(time*2.16+t.x*.7)
    const drive=walk*(1-low)
    const pace=strideLength(t)
    const stance=.5-.113*run
    const travel=pace*stance*.5*drive
    const shift=weight*(.132-.062*run)*(drive+.46*t.pivot)
    const extension=Math.sqrt(4.47**2-(travel*bob)**2)
    const pelvis=.34+(extension-.062*drive-.09*run+.028*breath)*Math.cos(crouch)
    this.hips.position.set(shift,pelvis,-.19*low)
    const lunge=bite?clamp(1.48-a.aim.y/h,.45,.76):.16
    const twist=grab?t.hand*(drawBack*.52-reach*(sweep?.56:.38)):0
    this.spine.rotation.set(.061+.271*run-stagger*.16-.24*drawBack+low*.91+
      (grab&&a.aim.y>h*.85?-.14:lunge)*reach+.012*breath,
      -.183*Math.sin(phase-.21)*drive+twist,-.36*shift+stagger*.12+t.hand*low*.11)
    this.spine.position.copy(waist).sub(aim.copy(waist).applyQuaternion(this.spine.quaternion))
    const look=t.chasing?clamp(Math.atan2(h*.9-pilot.y,Math.max(3,Math.hypot(pilot.x-p.x,pilot.z-p.z))),-.46,.74):0
    const glance=sweep?smooth(wind*3)*(1-release):0
    this.head.rotation.set(-this.spine.rotation.x*.75+lerp(look,.74,glance)*.68+.022*Math.sin(time*2.1),
      t.lookYaw*(1-reach)-this.spine.rotation.y*.66,.21*shift+.024*breath)
    const blink=1-.948*smooth((Math.cos(time*1.77+t.z)-.985)/.015)
    for(const eye of this.eyes)eye.scale.y=blink
    if(this.tail)this.tail.rotation.set(.11+.44*run+.16*Math.sin(phase*2-.7)*drive+.32*reach,0,.19*weight*drive)
    const snarl=.023+.136*stagger+(bite?.86*drawBack+.07*reach:.136*run+.35*drawBack)
    this.jaw.rotation.x=snarl*.65
    this.jaw.position.z=.06+snarl*.22
    for(const {panel,s} of this.panels){
      panel.rotation.x=-.048-.17*drive-.35*Math.abs(Math.sin(phase-.23))*drive-(s>0?crouch*.93:0)
      panel.rotation.z=s*.109*bob*drive+.027*Math.sin(3*time)
    }
    for(const {s,thigh,knee,ankle,arm,elbow,palm,fingers,elbowMark} of this.limbs){
      // A step starts at heel strike. During stance the ankle travels
      // backwards by the distance the root advances, then toes off and
      // swings forward. Solve the two bones to that ankle, not vice versa.
      const cycle=(phase/(2*Math.PI)-s*.25+1)%1
      const swing=clamp((cycle-stance)/(1-stance))
      const arc=Math.sin(Math.PI*swing)
      const pivot=t.pivot*Math.max(0,Math.cos(phase)*s)
      const advance=cycle<stance?1-2*cycle/stance:2*smooth(swing)-1
      const forward=travel*advance-.33*run*arc
      const roll=(.47+.61*run)*arc*(1-swing)*drive
      const lift=arc*arc*(.51+.78*run)*drive+.32*pivot
      const spread=s*(.066+low*.187-.018*drive)-shift*.19
      const vertical=(pelvis-.342-lift-.79*Math.sin(roll))/Math.cos(spread)
      const distance=clamp(Math.hypot(vertical,forward),.18,4.55)
      const flex=Math.acos(clamp((distance**2-2.36**2-2.19**2)/(2*2.36*2.19),-1,1))
      const angle=-Math.atan2(forward,vertical)-Math.atan2(2.19*Math.sin(flex),2.36+2.19*Math.cos(flex))
      thigh.rotation.set(angle,0,spread,'ZXY')
      knee.rotation.x=flex
      ankle.rotation.set(roll-angle-flex,s*(.08+.18*pivot),-spread,'XZY')
      const stride=Math.sin(phase-.162)*s*drive
      const raise=sweep?(s===t.hand?1.39:.35):.76
      arm.rotation.set(stride*(.44+.37*run)-.064+.035*breath+(sweep&&s!==t.hand?.52*reach:0),0,
        s*(.158+.109*run+drawBack*raise+stagger*.32+.22*low))
      elbow.rotation.set(-.22-.95*run-.77*drawBack-.1*stride,0,-s*.063)
      palm.rotation.set(-.109*s*Math.cos(phase-.44)*drive,-s*(1.03-.31*run)*(1-reach),0)
      fingers.rotation.x=-.344-1.03*run+.069*breath
      arm.scale.y=1
      if(elbowMark?.cut){
        arm.rotation.set(.07+.05*bob,0,s*.15)
        elbow.rotation.x=-.06
        fingers.rotation.x=-.12
      }else if(grab&&s===t.hand){
        // Bend the elbow out from the ribcage. A sweep follows through
        // across the lane after the palm has passed the committed point.
        const target=this.spine.worldToLocal(aim.copy(a.aim)).sub(arm.position)
        if(sweep)target.x-=s*1.62*smooth(release*3)
        const length=target.length(),d=clamp(length,.32,3.72)
        target.normalize()
        const along=(d*d+1.75**2-1.97**2)/(2*d)
        const pole=this.pole.set(s,-.46,-.89)
        pole.addScaledVector(target,-pole.dot(target)).normalize()
        pole.multiplyScalar(Math.sqrt(Math.max(0,1.75**2-along**2))).addScaledVector(target,along)
        const lower=target.multiplyScalar(d).sub(pole).normalize()
        const rotation=this.reachRotation.setFromUnitVectors(down,pole.normalize())
        arm.quaternion.slerp(rotation,reach)
        rotation.invert().multiply(this.foreRotation.setFromUnitVectors(down,lower))
        elbow.quaternion.slerp(rotation,reach)
        arm.scale.y=lerp(1,clamp(length/3.72,1,1.42),reach)
        fingers.rotation.x=lerp(fingers.rotation.x,-.106-1.21*smooth((a.age-a.windup+.048)/.125),reach)
      }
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
  pole=v()
  foreRotation=new T.Quaternion()
  reachRotation=new T.Quaternion()
}

export class TitanView {
  batches=[]
  constructor(scene,t){
    this.group=new T.Group()
    scene.add(this.group)
    const materials=this.materials={}
    const textures=giantSurfaces()
    for(const [shape,list] of Object.entries(t.body.parts)){
      const finish=shape==='round'||shape==='box'||shape==='tooth'?'plain':shape==='lock'?'hair':
        ['flap','sash','wrap','band','breeches'].includes(shape)?'cloth':'skin'
      const material=materials[finish]??=lit(new T.MeshLambertMaterial({
        vertexColors:finish!=='plain',...textures[finish]
      }),'actor')
      // Only the skin and polish masks vary per instance.
      const base=shapes[shape],geometry=new T.BufferGeometry()
      geometry.index=base.index
      geometry.attributes={...base.attributes}
      if(shape==='skull'){
        for(const key of ['position','normal'])
          geometry.setAttribute(key,base.attributes[key].clone().setUsage(T.DynamicDrawUsage))
      }
      geometry.setAttribute('finish',new T.InstancedBufferAttribute(
        new Float32Array(list.flatMap(part=>[part.scatter,shape==='band'?.46:part.scatter?.048:0])),2))
      const mesh=new T.InstancedMesh(geometry,material,list.length)
      mesh.frustumCulled=false
      mesh.receiveShadow=true
      this.group.add(mesh)
      this.batches.push({mesh,shape})
    }
    this.shadow=new T.Mesh(shadowShape,contactShadow(0x201a2e))
    this.shadow.rotation.x=-Math.PI/2
    this.group.add(this.shadow)
    this.feet=t.body.limbs.map(()=>{
      const foot=new T.Mesh(shadowShape,contactShadow(0x201a2e))
      this.group.add(foot)
      return foot
    })
  }

  update(t,cam,pilot,enabled,capturing=false){
    const h=t.height,p=t.pos,d=t.fall
    const visible=enabled&&p.distanceToSquared(cam.position)<260**2
    this.shadow.visible=visible
    for(const {mesh} of this.batches)mesh.visible=visible
    for(const foot of this.feet)foot.visible=visible&&d<.65
    if(!visible)return
    const scale=t.body.root.scale.x
    const spread=smooth((d-.22)/.62)
    const base=t.body.hips.getWorldPosition(this.shadow.position).setY(.135)
    this.shadow.rotation.set(-Math.PI/2,t.body.root.rotation.y,0,'YXZ')
    this.shadow.scale.set(2.4*scale,(2.3+4.8*spread)*scale,1)
    this.shadow.material.opacity=.37+.06*spread
    for(let i=0;i<this.feet.length&&d<.65;i++){
      const foot=this.feet[i],ankle=t.body.limbs[i].ankle
      foot.position.set(0,0,.33).applyMatrix4(ankle.matrixWorld)
      foot.material.opacity=.7*clamp(1.3-foot.position.y/scale)*(1-spread)
      foot.position.y=.141
      foot.rotation.copy(this.shadow.rotation)
      foot.scale.set(.66*scale,1.03*scale,1)
    }
    // Let the pilot stay visible if the camera passes through a giant.
    const view=aim.subVectors(cam.position,pilot)
    const u=clamp(((base.x-pilot.x)*view.x+(base.z-pilot.z)*view.z)/Math.max(.001,view.x**2+view.z**2))
    // A Titan directly ahead of the pilot can be within the fade radius
    // at blade contact. Fade only when it lies toward the camera.
    const occluded=!capturing&&u>0&&pilot.y+view.y*u<h*(1-.79*spread)&&Math.hypot(base.x-pilot.x-u*view.x,base.z-pilot.z-u*view.z)<h*.14
    for(const material of Object.values(this.materials)){
      material.transparent=occluded
      material.opacity=occluded?.19:1
      material.depthWrite=!occluded
    }
    // A settled body keeps its instance buffers until the next round.
    if(this.resting===t)return
    this.resting=d===1?t:null
    t.body.root.updateMatrixWorld()
    for(const {mesh,shape} of this.batches){
      if(shape==='skull')flexJaw(mesh.geometry,t.body.jaw)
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
