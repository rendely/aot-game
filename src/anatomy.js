import * as T from 'three'
import {clamp,lerp,random} from './math.js'
import {noiseField,dataMap} from './relief.js'

const tau=2*Math.PI
const ridge=(x,width)=>Math.exp(-(x*x)/(width*width))
const mound=(x,y,w,h)=>ridge(x,w)*ridge(y,h)

// Horizontal sections [height, half width, half depth, offset]. Interpolate
// the silhouette first, then carve landmarks into the continuous surface.
// Duplicate the back seam for UVs, but share its shading normal.
function loft(rows,sides,steps=1,sculpt=null){
  const pos=[],uv=[],color=[],indices=[],stride=sides+1
  const count=(rows.length-1)*steps
  function curve(i,t,k){
    const at=j=>rows[clamp(j,0,rows.length-1)][k]||0
    const a=at(i),b=at(i+1)
    const m=(b-at(i-1))*.5,n=(at(i+2)-a)*.5
    return lerp(a,b,t*t*(3-2*t))+t*(1-t)*((1-t)*m-t*n)
  }
  for(let j=0;j<=count;j++){
    const i=Math.floor(j/steps),t=j/steps-i
    const y=curve(i,t,0),w=curve(i,t,1),d=curve(i,t,2),z=curve(i,t,3)
    for(let k=0;k<=sides;k++){
      const u=k/sides,a=(u-.5)*tau,c=Math.cos(a)
      const p={x:w*Math.sin(a),y,z:z+d*c,light:1,flush:0}
      if(sculpt)sculpt(p,c,a)
      pos.push(p.x,p.y,p.z)
      uv.push(u,(p.y-rows[0][0])/(rows.at(-1)[0]-rows[0][0]))
      color.push(p.light,p.light*(1-p.flush),p.light*(1-p.flush*.85))
      if(j&&k){
        const o=j*stride+k
        indices.push(o-stride-1,o-stride,o-1,o-1,o-stride,o)
      }
    }
  }
  const last=count*stride
  for(let i=1;i<sides-1;i++)indices.push(0,i+1,i,last,last+i,last+i+1)
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  g.setAttribute('color',new T.Float32BufferAttribute(color,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  g.setIndex(indices)
  g.computeVertexNormals()
  const normal=g.attributes.normal,l=new T.Vector3(),r=l.clone()
  for(let j=0;j<=last;j+=stride){
    l.fromBufferAttribute(normal,j).add(r.fromBufferAttribute(normal,j+sides)).normalize()
    normal.setXYZ(j,l.x,l.y,l.z)
    normal.setXYZ(j+sides,l.x,l.y,l.z)
  }
  return g
}

function torso(p,c){
  const x=Math.abs(p.x),y=p.y
  const abs=mound(x-.31,y-1.61,.32,.84)
  const pec=mound(x-.63,y-2.64,.68,.42)
  const center=ridge(x,.076)
  const collar=ridge(y-3.1-.099*x,.064)*ridge(x-.62,.64)
  const neck=ridge(x-.16-.62*(y-3.23),.066)*ridge(y-3.5,.37)
  const ribs=ridge(x-.91+.36*(2.26-y),.154)*ridge(y-1.99,.56)
  const navel=mound(x,y-.92,.054,.074)
  if(c>=0){
    const cut=ridge(y-2.26-.12*(x-.48)**2,.085)*ridge(x-.64,.61)
    const linea=center*ridge(y-2,.98)
    const inguinal=ridge(y-.32-.84*x,.06)*ridge(x-.66,.31)
    const groove=abs*(.5+.5*Math.cos(14.5*(y-1.39)))**3
    p.z+=c*(.236*pec+.123*abs-.046*groove-.059*linea-.035*cut+.061*collar+
      .04*neck-.028*inguinal+.043*ribs*Math.sin(y*18+x*6)-.038*navel)
    p.light-=.28*cut+.18*linea+.16*groove+.45*navel+.16*inguinal+.14*ribs
      +.18*ridge(y-3.03-.095*x,.079)*ridge(x-.67,.57)
  }else{
    const spine=center*ridge(y-2.23,1.41)
    const scapula=mound(x-.74-.31*(y-2.65),y-2.65,.454,.54)
    const tendon=ridge(x-.205,.117)*ridge(y-2.08,1.31)
    p.z-=(-c)*(.143*scapula+.079*tendon-.061*spine+.045*neck)
    p.light-=.31*spine+.12*mound(x-.79,y-2.12,.47,.23)
  }
  p.light*=1-.25*ridge(y-.32,.32)-.26*ridge(y-3.69,.23)
  p.flush=.085*(1-c*c)+.088*ridge(y-3.7,.28)
}

function face(p,c){
  if(c<=0)return
  const x=Math.abs(p.x),y=p.y
  const brow=mound(x-.208,y-.938-.18*x,.188,.064)
  const eye=mound(x-.222,y-.835-.074*x,.171,.093)
  const cheek=mound(x-.308,y-.722,.158,.098)
  const hollow=mound(x-.376,y-.551,.117,.152)
  const nose=mound(x,y-.768,.076,.212)
  const tip=mound(x,y-.66,.092,.074)
  const wing=mound(x-.088,y-.636,.057,.044)
  const crease=ridge(x-.126+(.98*(y-.63)),.027)*ridge(y-.557,.107)
  const opening=ridge(y-.417,.023)*Math.exp(-((x/.216)**8))
  const lips=(ridge(y-.458-.012*ridge(x-.06,.05),.022)+ridge(y-.371,.025))*ridge(x,.19)
  const lip=mound(x,y-.467,.237,.129)
  const fold=ridge(y-.314,.024)*ridge(x,.16)
  const browShadow=mound(x-.211,y-.923-.176*x,.164,.029)
  const jaw=ridge(y-.273,.13)*ridge(x,.235)
  const lowerLid=ridge(y-.781-.11*x,.016)*ridge(x-.21,.102)
  const nostril=mound(x-.068,y-.618,.033,.016)
  const frown=mound(x-.044,y-1.03,.017,.1)
  const temple=mound(x-.48,y-.876,.11,.179)
  const wrinkle=ridge(y-1.103-.27*x*x,.012)+.65*ridge(y-1.153-.23*x*x,.011)
  p.z+=c*(.103*brow-.083*eye+.062*cheek-.044*hollow+.125*nose+.121*tip+
    .039*lips-.128*opening+.042*jaw-.018*fold+.019*lowerLid-.024*nostril+
    .072*wing-.024*crease+.067*lip-.017*frown-.029*temple-.009*wrinkle)
  p.y+=.022*ridge(y-.42,.096)*c*(1-ridge(x,.172))
  p.light*=1-.61*eye-.13*hollow-.26*crease-.18*frown-.15*temple-.1*wrinkle-
    .36*mound(x,y-.597,.143,.033)-.14*mound(x-.224,y-.762,.144,.034)
  p.light*=1-.858*opening-.248*lips-.27*fold-.49*browShadow-.65*nostril-.16*lowerLid
  p.flush=.27*cheek+.21*tip+.21*wing+.19*lip+.12*eye+.27*lips+.4*opening
}

function leg(p,c,a){
  const y=p.y
  const quad=ridge(y+1.27,.72)*Math.cos(5*a+.44*y)
  const tendon=ridge(y+1.94,.311)*Math.cos(4*a)
  p.z+=c*(.053*quad+.031*tendon)
  p.x*=1+.046*quad
  p.light+=.08*quad-.17*ridge(y+2.24,.16)
  p.flush=.14*ridge(y+2.18,.32)
}
function shin(p,c,a){
  const bone=ridge(a,.26)*ridge(p.y+1.13,.74)
  const patella=mound(p.x,p.y,.203,.212)*Math.max(0,c)
  p.z+=.048*bone+.081*patella
  p.light+=.09*bone-.2*ridge(p.y+.26,.094)-.19*ridge(p.y+2.14,.21)
  p.flush=.19*ridge(p.y,.34)
}
function arm(p,c,a){
  const y=p.y
  const muscle=ridge(y+.94,.5)
  const delta=ridge(y+.095,.432)
  const tendon=ridge(a,.46)*ridge(y+1.56,.12)
  p.z+=c*(.062*muscle+.033*delta)-.024*tendon
  p.light-=.24*tendon+.13*ridge(y+.54,.085)-.074*muscle*Math.cos(a*3)
  p.flush=.17*ridge(y+1.63,.22)
}
function pleats(p,c,a){
  const folds=Math.cos(a*12+p.y*.72)+.38*Math.sin(a*23-p.y*2)
  p.z+=c*.033*folds
  p.light=.84+.19*folds
}

export const shapes={
  body:loft([[-.28,.84,.51],[.32,.97,.59],[.8,.913,.554],[1.21,.919,.565],
    [1.65,1.01,.593],[2.09,1.208,.663],[2.5,1.361,.716],[2.85,1.408,.693],
    [3.075,1.38,.572],[3.21,1.19,.486],[3.32,.764,.415],[3.5,.452,.397],
    [3.66,.394,.395,.018],[3.9,.37,.358,.082]],56,5,torso),
  skull:loft([[.124,.113,.118,.327],[.173,.266,.223,.261],[.269,.37,.319,.182],
    [.326,.392,.359,.136],[.375,.412,.386,.111],[.398,.421,.392,.103],
    [.423,.431,.399,.098],[.447,.44,.409,.09],[.48,.449,.431,.078],
    [.535,.46,.469,.056],[.61,.492,.521,.023],[.655,.497,.527,.02],
    [.733,.532,.541,.012],[.788,.534,.546,.01],[.851,.543,.553,.005],
    [.915,.55,.558],[.963,.553,.562],[1.037,.56,.556,-.008],[1.12,.556,.554,-.018],
    [1.32,.455,.48,-.037],[1.46,.268,.315,-.061],[1.514,.069,.086,-.079]],96,3,face),
  tooth:loft([[-.5,.64,.62],[-.438,.967,.909],[.201,1,1],[.5,.89,.92]],10),
  breeches:loft([[-.825,.564,.64],[-.79,.582,.664],[-.665,.58,.656],
    [-.55,.60,.676],[-.17,.599,.632],[.13,.524,.54]],32,2,pleats),
  thigh:loft([[-2.59,.139,.17],[-2.36,.332,.348],[-2.07,.371,.41],
    [-1.74,.446,.479],[-1.16,.509,.548,.04],[-.53,.555,.607],[.12,.468,.482],[.37,.28,.273]],24,3,leg),
  shin:loft([[-2.26,.183,.187],[-1.99,.215,.241],[-1.51,.237,.281,-.025],
    [-1.08,.331,.39,-.089],[-.71,.386,.426,-.088],[-.32,.335,.341,-.021],
    [0,.347,.354],[.215,.253,.229],[.31,.12,.143]],24,3,shin),
  upper:loft([[-1.97,.103,.156],[-1.75,.278,.269],[-1.52,.292,.31],[-1.13,.386,.402],
    [-.853,.407,.391],[-.531,.426,.422],[-.23,.523,.503],[.03,.516,.48],[.209,.38,.346],[.304,.142,.157]],24,3,arm),
  forearm:loft([[-1.62,.184,.156],[-1.47,.191,.175],[-1.14,.224,.228],[-.86,.27,.308],
    [-.443,.352,.377],[-.14,.318,.315],[.06,.268,.245],[.22,.126,.138]],20,3,(p,c,a)=>{
      p.z+=c*.019*Math.cos(5*a+p.y)
      p.light-=.18*ridge(p.y+1.54,.041)+.15*ridge(p.y,.127)
      p.flush=.15*ridge(p.y,.25)
    }),
  // Widen the heel of the hand into a shallow cup. Ridges on the back
  // follow the four knuckles, with two folds across the palm.
  palm:loft([[-.55,.164,.044,.021],[-.51,.24,.074,.014],[-.45,.277,.096,.003],
    [-.36,.285,.105],[-.25,.273,.111],[-.15,.247,.12],[-.05,.195,.128],
    [.04,.165,.126],[.105,.124,.098]],24,3,(p,c)=>{
      const tendon=Math.cos(46*p.x)*ridge(p.y+.36,.17)
      const fold=ridge(p.y+.4-.34*p.x*p.x,.022)+ridge(p.y+.26+.17*p.x,.019)
      p.z+=c<0?.011*tendon:.32*p.x*p.x-.009*fold
      p.light-=c<0?.07*tendon:.21*fold
      p.flush=.18*ridge(p.y+.47,.083)
    }),
  // Each segment runs from its joint at y=0 to the next pivot at -1.
  // The full rounded ends keep the knuckles joined at deep flexion.
  digit:loft([[-1.26,.18,.19],[-1.19,.68,.71],[-1.04,.935,.963],[-.93,.982,1],
    [-.81,.948,.936],[-.69,.926,.988,.044],[-.38,.952,1.016,.068],
    [-.21,.965,.946],[-.12,1.01,.984],[.013,1.034,1.04],[.17,.866,.871],
    [.28,.425,.393],[.295,.12,.12]],12,1,(p,c)=>{
      const joint=ridge(p.y+.12,.15)+ridge(p.y+.93,.14)
      p.flush=.145*joint
      p.light-=.09*joint+(c>.25?.24:.13)*(ridge(p.y+.21,.048)+ridge(p.y+.81,.046))
    }),
  foot:loft([[-.34,.24,.518,.266],[-.302,.315,.598,.269],[-.214,.333,.596,.26],
    [-.146,.30,.48,.193],[.01,.237,.301,.076],[.119,.211,.221,.025]],20,2,(p,c)=>{
      p.light-=.39*ridge(p.y+.35,.131)
      p.flush=.1
    }),
  band:loft([[-.5,.94,.94],[-.39,1,1],[.39,1,1],[.5,.94,.94]],24),
  wrap:loft([[-.68,1.235,.879],[-.38,1.196,.814],[-.17,1.17,.78],[.21,1.092,.67],[.47,1,.63]],48,2,pleats),
  sash:loft([[-.16,1.106,.739],[-.12,1.11,.749],[0,1.096,.717],[.102,1.09,.717],[.14,1.062,.704]],32,2),
  flap:loft([[-1.98,.45,.054,.192],[-1.76,.63,.079,.16],[-.97,.706,.122,.09],
    [-.56,.693,.125,.07],[0,.76,.115,0]],36,4,(p,c,a)=>{
      pleats(p,c,a)
      p.y+=.071*Math.cos(13*p.x)*ridge(p.y+1.98,.18)
    }),
  lock:loft([[-1,.031,.046,.396],[-.71,.417,.513,.276],[-.19,.85,.91,.068],
    [.39,1,.964,-.16],[.78,.761,.789,-.237],[1,.214,.238,-.19]],10,2,(p,c,a)=>{
      p.x+=.225*p.y*p.y
      p.light=.79+.19*Math.cos(a*4)+.22*p.y
    }),
  box:new T.BoxGeometry(),
  round:new T.SphereGeometry(1,12,8)
}

// Blend the skin of the lower face from the lips to the jaw hinge.
// The skull stays continuous during the snarl and the full bite animation.
const skull=shapes.skull.attributes
const weights=[]
for(let i=0;i<skull.position.count;i++){
  const y=skull.position.getY(i),z=skull.position.getZ(i)
  if(y>.64)break
  const front=clamp((z-.15)/.27)
  const w=lerp(clamp((.64-y)/.32),clamp((.427-y)/.022),front)
  if(w>0)weights.push([i,w])
}
export function flexJaw(geometry,jaw){
  const {position,normal}=geometry.attributes
  const c=Math.cos(jaw.rotation.x)-1,s=Math.sin(jaw.rotation.x)
  for(const [i,w] of weights){
    const y=skull.position.getY(i)-.54,z=skull.position.getZ(i)-.06
    position.setY(i,.54+y+w*(c*y-s*z))
    position.setZ(i,.06+z+w*(s*y+c*z+jaw.position.z-.06))
    const ny=skull.normal.getY(i),nz=skull.normal.getZ(i)
    normal.setY(i,ny+w*(c*ny-s*nz))
    normal.setZ(i,nz+w*(s*ny+c*nz))
  }
  position.needsUpdate=normal.needsUpdate=true
}

// Albedo and tangent normals are generated once and shared by every rig.
// Pigment, fine pores and shallow vein branches live at different scales.
// Hair fibers and crossed yarns follow the local UVs as the character moves.
function surface(kind,n){
  const skin=kind==='skin',hair=kind==='hair'
  const rand=random(77),pixels=new Uint8Array(n*n*4),normals=new Uint8Array(n*n*4)
  const broad=noiseField(n,145,[[4,.65],[9,.37],[18,.21],[39,.12]])
  const fine=noiseField(n,47,[[31,.56],[75,.37],[155,.27]])
  const height=new Float32Array(n*n)
  for(let i=0;i<n*n;i++){
    const x=i%n,y=Math.floor(i/n),u=tau*x/n,w=tau*y/n
    const grain=rand()-.5,b=broad[i],f=fine[i]
    let red,green,blue
    if(skin){
      const vein=ridge(b+.12*f-.19,.026)*clamp(.4+fine[(i+7381)%(n*n)])
      const freckle=clamp((f+.19*grain-.529)*6)
      const tone=.914+.117*b+.081*f+.064*grain-.139*freckle
      red=tone-.17*vein
      green=tone-.103*b-.065*vein-.037*freckle
      blue=tone-.076*b-.052*vein-.027*freckle
      height[i]=.123*grain+.12*f+.15*vein-.122*freckle
    }else{
      const fibers=Math.sin(66*u+1.8*Math.sin(w)+b*2)
      const yarn=Math.cos(59*u)*Math.cos(64*w)+.42*Math.cos(19*w)
      const detail=hair?fibers:yarn
      red=green=blue=.797+.152*b+.115*grain+.103*detail
      height[i]=.173*detail+.09*grain
    }
    pixels.set([255*clamp(red),255*clamp(green),255*clamp(blue),255],i*4)
  }
  for(let i=0;i<n*n;i++){
    const x=i%n,j=i-x
    const dx=height[j+(x+n-1)%n]-height[j+(x+1)%n]
    const dy=height[(i+n*n-n)%(n*n)]-height[(i+n)%(n*n)]
    const k=127/Math.hypot(dx,dy,1)
    normals.set([128+k*dx,128+k*dy,128+k,255],4*i)
  }
  return {map:dataMap(pixels,n),normalMap:dataMap(normals,n)}
}
let maps
export function giantSurfaces(){
  return maps??={skin:surface('skin',512),cloth:surface('cloth',256),hair:surface('hair',256)}
}
