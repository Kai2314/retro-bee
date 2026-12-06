const fs=require('fs');
const els={};
const mkEl=()=>({addEventListener(n,f){(this.h=this.h||{})[n]=f},getContext:()=>new Proxy({},{get:(t,k)=>k==='measureText'?()=>({width:1}):()=>{},set:()=>true}),getBoundingClientRect:()=>({left:0,top:0,width:360,height:520}),style:{},setPointerCapture(){},textContent:''});
global.document={getElementById:id=>els[id]=els[id]||mkEl(),addEventListener(n,f){(this.h=this.h||{})[n]=f},hidden:false};
global.window={addEventListener(){},AudioContext:undefined};
global.localStorage={getItem:()=>null,setItem(){}};
global.navigator={};
let raf=null;global.requestAnimationFrame=f=>{raf=f};
global.performance={now:()=>T};let T=1000;
let src=fs.readFileSync('game.js','utf8').replace("lives = 4; dbl = 0","lives = 99999; dbl = 99999");
eval(src);
try{
raf(T);
els.game.h.pointerdown({preventDefault(){},clientX:100,pointerId:1});
const lv=els.level;
let maxL=0;
for(let i=0;i<400000;i++){T+=16;raf(T);els.game.h.pointermove({preventDefault(){},clientX:(Math.floor(i/40)*97%300)+30});maxL=Math.max(maxL,+els.level.textContent);}
console.log('ok level',maxL);}catch(e){console.log('ERR',e.stack)}
