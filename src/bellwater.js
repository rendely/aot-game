import {random,v} from './math.js'
import {gate} from './world.js'

// Looking north from the old curtain wall, all three lines start at the
// same height. Each first pair of anchors is within the stock 100 m reach.
export const outerRoutes=[
  {name:'Bellwater Canal',start:v(0,47.3,gate.exit+2),hint:'Dive under the arches or climb between the two decks.'},
  {name:'Foundry',start:v(-150,47.3,gate.exit+2),hint:'Alternate hooks to weave between the chimneys.'},
  {name:'East Docks',start:v(155,47.3,gate.exit+2),hint:'Catch a crane arm. Tap Shift to swing across the basin.'}
]
export const waterways=[
  {x:0,z:-450,w:22,d:210},
  {x:155,z:-443,w:100,d:220}
]

const limestone=0xffe2b8,brick=0xb65335,iron=0x304456,teal=0x27747a,gold=0xffb632
const sides=[-1,1]

export function buildBellwater(m,world,{house,tower,tree,pole,lanterns}){
  const rnd=random(9401)
  const supply=(x,z,h=0)=>world.refillSites.push(v(x,h+1,z))
  // A span is solid only between its underside and deck. The downward
  // face lets the pilot see exactly where an overhead hook will land.
  function solid(x,z,w,d,base,top,color,mat='stone',tile=3){
    world.add(x,z,w,d,top,0,0,base)
    m.box(x,(top+base)/2,z,w,top-base,d,color,mat,tile,.72)
    if(base)m.face([[x-w/2,base,z-d/2],[x+w/2,base,z-d/2],
      [x+w/2,base,z+d/2],[x-w/2,base,z+d/2]],color,mat,w/tile,d/tile,.62)
  }
  function lamp(x,y,z){
    m.box(x,y,z,.65,1.12,.65,0xffda86,'lamp')
    m.box(x,y+.61,z,.88,.16,.88,iron)
    m.box(x,y-.61,z,.88,.16,.88,iron)
    lanterns.push([x,y,z])
  }
  for(const {start:{x,y,z}} of outerRoutes){
    solid(x,z+1,12,6,46,y,teal,'cupola')
    for(const s of sides){
      m.plane(x+s*5,y+.02,z+1,.28,6,gold)
      pole(x+s*5,y,z+2,1.4)
    }
  }

  // Canal. Alternate high and low crowns. On the last crossing a second
  // deck connects the belfries, leaving a fast middle line through them.
  function bridge(z,h){
    const r=13,rise=7
    solid(0,z,33,6,h,h+3,limestone)
    const arc=(a,lip=0)=>[Math.sin(a)*(r+lip),h-rise+Math.cos(a)*(rise+lip)]
    for(let i=-8;i<8;i++){
      const a=i*Math.PI/16,b=(i+1)*Math.PI/16
      const [x,y]=arc(a),[u,t]=arc(b)
      world.add((x+u)/2,z,u-x,6,h,0,0,(y+t)/2)
      m.face([[x,y,z-3],[u,t,z-3],[u,t,z+3],[x,y,z+3]],0xb99a77,'stone',1,2)
      for(const s of sides){
        const face=(points,depth,tint,mat)=>m.face(points.map(([x,y])=>[s*x,y,z+s*depth]),tint,mat)
        face([[x,y],[u,t],[u,h],[x,h]],3,limestone,'stone')
        const key=Math.abs(i+.5)<1,lip=key?1.7:1
        face([arc(a),arc(b),arc(b,lip),arc(a,lip)],3.07,key?gold:i%2?0xcca180:limestone)
      }
    }
    for(const s of sides){
      m.box(0,h+.35,z+s*3,33,.44,.4,teal)
      m.box(0,h+2.75,z+s*3,33,.42,.5,gold)
      for(let j=-4;j<=4;j++)m.box(j*3,h+1.55,z+s*3,2,1.05,.16,teal)
      for(const e of sides)lamp(s*12,h-4,z+e*3.35)
    }
  }
  for(const [z,h] of [[-338,16],[-402,29],[-466,10],[-530,22]]){
    bridge(z,h)
    for(const s of sides){
      if(z===-338){
        tower(s*16.85,z,54)
        m.sides(s*16.85,z,8.2,8.2,25,44,0xffffff,'banner')
      }else if(z===-530)tower(s*16.85,z,59,true)
      else{
        solid(s*16.5,z,7,8,0,h+4,limestone)
        m.sides(s*16.5,z,7.1,8.1,h-8,h+2,0xffffff,'banner')
        pole(s*16.5,h+4,z,1.25)
      }
    }
    if(z===-530)bridge(z,46)
    supply(0,z,h+3)
  }
  // The gate road carries the evacuees under the first crossing. Keep
  // the centre of the causeway clear all the way to the canal.
  m.plane(0,.018,-312,16,64,0xffdb9c,'road',3,11)
  for(const s of sides){
    m.plane(s*7.6,.04,-312,.38,64,gold)
    for(let i=0;i<4;i++)tree(s*9,-291-i*11,9+i,true)
    for(let j=0;j<5;j++){
      const z=-306-j*64
      for(const x of [31,53]){
        for(const offset of [-11,11]){
          const h=11+Math.floor(rnd()*17)
          house(s*x,z+offset,18,20,h,4+rnd()*3,rnd()<.5?0:1)
        }
      }
      tree(s*19,z,10,true)
      for(const off of [-12,12])tree(s*64,z+off,9+3*rnd(),false)
      if(j%2===0)supply(s*66,z)
    }
    for(let i=0;i<10;i++){
      const z=-354-i*21
      m.box(s*11.5,1.25,z,.22,2.5,.22,iron)
      lamp(s*11.5,3,z)
    }
    house(s*15,-575,16,20,26,6,0)
  }
  tower(0,-575,67,true)
  supply(0,-312)
  supply(0,-450)
  supply(0,-562)

  // Riveted ironwork is shared by the mill gantries and the dock cranes.
  // Put the diagonal bracing on both faces of a catchable box girder.
  function girder(x,z,length,h){
    solid(x,z,length,4,h,h+3,iron,'cupola',4)
    const count=Math.round(length/3),step=length/count
    for(const s of sides){
      for(const y of [h+.17,h+2.83])m.box(x,y,z+s*2,length,.33,.36,gold)
      for(let i=0;i<count;i++){
        const a=i*step-length/2,b=a+step
        const y=i%2?2.7:.3
        const brace=[[a,y],[a+.38,y],[b,3-y],[b-.38,3-y]]
          .map(([u,v])=>[x+s*u,h+v,z+s*2.05])
        m.face(i%2?brace.reverse():brace,0xf0a941)
      }
    }
  }

  function chimney(x,z,h){
    solid(x,z,7,7,0,h,brick,'stone',2.6)
    m.box(x,2,z,7.55,4,7.55,iron,'stone',3)
    for(let y=7;y<h-11;y+=9)m.sides(x,z,7.22,7.22,y,y+.54,iron)
    m.sides(x,z,7.1,7.1,h-10,h-5,limestone,'stone',3)
    for(const y of [h-10,h-6,h-2])m.box(x,y,z,7.6,.72,7.6,iron)
    m.box(x,h-.5,z,8,1,8,gold)
    m.plane(x,h+.02,z,5.8,5.8,0x292832)
  }
  // Paired factory roofs form a valley along each mill. The chimneys
  // stagger across the centreline, alternately opening a left/right gap.
  for(const s of sides){
    for(let i=0;i<6;i++){
      const z=-312-50*i,h=[18,30,14,38,23,16][s===1?i:5-i]
      for(const dx of [30,48]){
        const x=-150+s*dx
        world.add(x,z,18,36,h,5,0)
        m.box(x,h/2,z,18,h,36,0xcd7653,'stone',3)
        m.sides(x,z,18.1,36.1,4,h-1,0xf3b88d,'bay3',4)
        for(const end of sides){
          const a=x+end*9,b=z+end*18
          m.face([[x-end*9,h,b],[a,h,b],[x,h+5,b]],brick,'stone',5,2)
          m.face([[a,h,b],[a,h,z-end*18],[x,h+5,z-end*18],[x,h+5,b]],teal,'tiles',9,3)
          if(end===(dx===30?-s:s))for(let n=-2;n<=2;n++)m.box(a,h/2,z+n*8,.42,h,.68,brick)
        }
        for(const y of [4,h-.45])m.sides(x,z,18.36,36.36,y-.5,y,iron)
      }
    }
    chimney(-150+s*12,-346,54+s*5)
    chimney(-150+s*14,-573,54-s*9)
    m.plane(-150+s*10,.022,-440,.38,300,gold)
  }
  supply(-150,-309)
  for(const [x,z,h] of [[-153,-397,68],[-144,-442,40],[-156,-490,74],[-148,-536,36]])chimney(x,z,h)
  for(const [z,h] of [[-373,25],[-465,38],[-560,17]]){
    for(const s of sides)solid(-150+s*19,z,4,6,0,h,iron,'cupola')
    girder(-150,z,42,h)
    supply(-150,z,h+3)
    supply(-150,z)
  }

  // Thin stays are trim, like the flagpoles. The spars, cargo, crane
  // arms and decks all use solids so they can take a hook.
  function stay(a,y,b,t,z){
    const strip=[[a,y,z],[b,t,z],[b,t+.24,z],[a,y+.24,z]]
    m.face(strip,iron)
    m.face(strip.reverse(),iron)
  }
  // The wide basin leaves long open swings between opposing
  // booms, with suspended cargo for lower catches and piers for recovery.
  function crane(s,z,h,reach,drop){
    const x=155+s*39,tip=x-s*reach
    solid(x+s*2.5,z,25,15,0,3,0xbc835b)
    solid(x,z,6,6,3,h+10,teal,'cupola',4)
    girder(x-s*(reach-9)/2,z,reach+13,h)
    solid(x+s*7,z,7,6,h-4,h,brick)
    for(let y=6;y<h-4;y+=7)m.sides(x,z,6.12,6.12,y,y+.63,limestone)
    m.box(x,h+9.6,z,6.6,.8,6.6,gold)
    pole(x,h+10,z)
    for(const e of sides){
      stay(x,h+9,tip,h+3,z+e*1.62)
      stay(x,h+9,x+s*10,h+3,z+e*1.62)
      m.box(tip+e*1.7,h-drop/2,z,.14,drop,.16,iron)
      lamp(tip,h+1.45,z+e*2.32)
      m.box(x-s*8,3.5,z+e*6,1,1,1,iron)
      m.box(x+s*2.5,2.5,z+e*7.5,25,.36,.14,limestone)
    }
    solid(tip,z,5,5,h-drop-4,h-drop,0xe99139,'ridge')
    for(const e of sides)m.box(tip+e*1.7,h-drop-2,z,.38,4.1,5.1,iron)
    supply(tip,z,h+3)
    supply(x+s*18,z)
  }
  crane(-1,-347,43,27,12)
  crane(1,-360,49,26,23)
  crane(1,-413,32,35,14)
  crane(-1,-458,59,39,31)
  crane(1,-505,44,40,26)
  crane(-1,-539,28,31,12)

  // Two moored coasters offer a low route along the quays. Leave the
  // centre open for long swings, with the yards reaching in from either side.
  function ship(x,z,h,color){
    const wood=0x90583c
    solid(x,z,12,38,0,4,wood,'ridge')
    solid(x,z+13,10,9,4,9,limestone,'bay3',3)
    solid(x,z-13,8,6,4,6,wood,'ridge')
    for(const s of sides){
      m.box(x+s*6,2.6,z,.25,2.5,38,color)
      m.box(x+s*6,3.8,z,.4,.26,38,gold)
      for(let i=-4;i<=4;i++)m.box(x+s*6.14,2.7,z+i*4,.14,.72,1.25,iron)
    }
    for(const [offset,top] of [[-6,h],[6,h-8]]){
      const a=z+offset
      solid(x,a,1.6,1.6,4,top,wood,'ridge')
      pole(x,top,a)
      for(const y of [top-5,top-12]){
        const w=y===top-5?14:21
        solid(x,a,w,1.8,y-1.5,y,limestone,'ridge')
        m.box(x,y,a,w+.6,.36,2,wood)
        for(const s of sides){
          stay(x,y+5,x+s*w/2,y,a)
          for(let i=1;i<4;i++)m.box(x+s*i*w/8,y-.77,a,.24,1.55,1.92,color)
        }
      }
    }
  }
  ship(123,-403,32,teal)
  ship(187,-458,40,brick)

  // A striped beacon marks the far quay from either end of the basin.
  solid(155,-574,14,14,0,60,limestone,'stone',4)
  for(let y=5;y<58;y+=16)m.sides(155,-574,14.1,14.1,y,y+8,brick,'stone',4)
  solid(155,-574,17,17,60,62,iron)
  solid(155,-574,10,10,62,69,iron,'cupola')
  m.sides(155,-574,10.1,10.1,63,68,0xffd376,'lamp')
  for(const s of sides)for(const e of sides)m.box(155+s*5,65.5,-574+e*5,.62,7,.62,iron)
  world.add(155,-574,12,12,69,8,2,69)
  m.cone(155,69,-574,Math.sqrt(72),8,teal,4,0,1,Math.PI/4)
  pole(155,77,-574)
  for(const x of [121,189]){
    house(x,-573,26,25,17,7,1)
    house(x,-307,26,24,14,5,1)
  }
  supply(155,-308)
  supply(155,-561)

  // Cross streets between the three runs open onto residential rows.
  for(const x of [-236,-79,83,234])for(let j=0;j<5;j++){
    const z=-309-j*64
    const w=Math.abs(x)>200?35:20
    for(const off of [-12,12]){
      if((j===1||j===3)&&off===12){
        tower(x,z+off,j===1?43:52)
        for(const s of sides)tree(x+s*8,z+off,11,true)
      }else house(x,z+off,w,22,12+Math.floor(19*rnd()),6,1)
    }
    if(Math.abs(x)>200&&j%2===0)supply(x+Math.sign(x)*22,z)
  }
}
