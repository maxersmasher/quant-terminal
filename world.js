// The 3D city. Every block is one box, and the graphics chip moves all of them.
import * as T from './three.js?v=3';
const COLS=126,ROWS=34,N=COLS*ROWS,DZ=2.3,FOV=40,TAN=Math.tan(FOV*Math.PI/360);
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v)),mix=(a,b,t)=>a+(b-a)*t,eio=k=>k<.5?4*k*k*k:1-Math.pow(-2*k+2,3)/2,eo=k=>1-Math.pow(1-k,4);
const rnd=i=>{const s=Math.sin(i*127.1+311.7)*43758.5453;return s-Math.floor(s)};
const col=h=>{const c=new T.Color(h);return[c.r,c.g,c.b]};
const GOLD=col('#ee9412'),UP=col('#3fcf94'),DOWN=col('#ff6a55'),BLUE=col('#4f7fe0'),PALE=col('#a9c4ff'),GREY=col('#596a92'),NAVY=col('#1b2c57'),WHITE=col('#ffffff');
export function create(canvas,data,{still=false,onFrame,onSlow}={}){
 const small=()=>innerWidth<760;let phone=small();
 const R=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance',alpha:false});
 R.toneMapping=T.ACESFilmicToneMapping;R.toneMappingExposure=1.05;
 const S=new T.Scene();S.fog=new T.FogExp2('#1c2347',.0056);
 const cam=new T.PerspectiveCamera(FOV,1,.5,900);
 /* sky with a low sun */
 const sky=new T.Mesh(new T.SphereGeometry(600,32,20),new T.ShaderMaterial({side:T.BackSide,depthWrite:false,fog:false,uniforms:{t:{value:0}},vertexShader:'varying vec3 p;void main(){p=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:`varying vec3 p;uniform float t;void main(){vec3 q=normalize(p);float h=q.y;vec3 a=vec3(.008,.014,.045),b=vec3(.028,.04,.13),c=vec3(.16,.075,.13),d=vec3(.62,.25,.07);
 vec3 s=mix(b,a,smoothstep(.08,.55,h));float side=pow(max(0.,dot(normalize(vec3(q.x,0.,q.z)),normalize(vec3(.34,0.,-1.)))),3.);s=mix(s,c,exp(-abs(h)*9.)*(.35+.65*side));s+=d*exp(-abs(h)*17.)*side*.75;
 vec3 sd=normalize(vec3(.34,.075,-1.));float g=dot(q,sd);s+=vec3(1.,.55,.18)*pow(max(g,0.),260.)*.8;s+=vec3(1.,.72,.36)*smoothstep(.9972,.9978,g)*1.5;gl_FragColor=vec4(s,1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`}));S.add(sky);
 /* blocks */
 const geo=new T.InstancedBufferGeometry(),bx=new T.BoxGeometry(1,1,1);geo.index=bx.index;geo.setAttribute('position',bx.attributes.position);geo.setAttribute('normal',bx.attributes.normal);geo.instanceCount=N;
 const at={};for(const [n,s] of[['aP',4],['bP',4],['aS',3],['bS',3],['aC',4],['bC',4]]){at[n]=new T.InstancedBufferAttribute(new Float32Array(N*s),s);at[n].setUsage(T.DynamicDrawUsage);geo.setAttribute(n,at[n])}
 const U={uT:{value:0},uD:{value:1},uA:{value:0},uH:{value:new T.Vector3(0,0,0)},uF:{value:0},uFog:{value:new T.Color('#1c2347')},uE:{value:1}};
 const mk=flip=>new T.ShaderMaterial({uniforms:{...U,uY:{value:flip}},side:flip<0?T.BackSide:T.FrontSide,vertexShader:`attribute vec4 aP,bP,aC,bC;attribute vec3 aS,bS;uniform float uT,uD,uA,uY;uniform vec3 uH;varying vec3 vC,vN,vL,vS,vW;varying float vG,vZ;
 void main(){float k=clamp((uT-aP.w)/uD,0.,1.),e=k<.5?4.*k*k*k:1.-pow(-2.*k+2.,3.)*.5,a=(k>0.&&k<1.)?sin(k*3.14159)*uA:0.,id=float(gl_InstanceID);
 vec3 p=mix(aP.xyz,bP.xyz,e),s=mix(aS,bS,e);vec4 c=mix(aC,bC,e);p.y+=a*(5.+mod(id,13.)*.9);float w=a*.55*(mod(id,2.)>.5?1.:-1.),cs=cos(w),sn=sin(w);p.xz=vec2(p.x*cs-p.z*sn,p.x*sn+p.z*cs);
 s.xz*=1.-a*.45;s.y=mix(s.y,min(s.y,1.),min(a,1.));float d=distance(p.xz,uH.xy);if(uH.z>0.&&d<9.){float f=(1.-d/9.);f*=f*uH.z;float u=s.y*f*.35;p.y+=u*.5;s.y+=u;c.a+=f*.8;}
 vec3 q=position*s,n=normal;float r=a*bP.w,c1=cos(r),s1=sin(r),c2=cos(r*.7),s2=sin(r*.7);mat3 m=mat3(c2,s1*s2,-c1*s2,0.,c1,s1,s2,-s1*c2,c1*c2);q=m*q;n=m*n;
 vec3 wp=p+q;wp.y*=uY;vW=wp;vN=n;vL=position;vS=s;vC=c.rgb;vG=c.a+a*.12;vec4 mv=viewMatrix*vec4(wp,1.);vZ=-mv.z;gl_Position=projectionMatrix*mv;}`,
 fragmentShader:`uniform float uF,uE;uniform vec3 uFog;varying vec3 vC,vN,vL,vS,vW;varying float vG,vZ;
 void main(){vec3 n=normalize(vN),v=normalize(cameraPosition-vW);float sun=max(dot(n,normalize(vec3(.62,.48,-.62))),0.),key=max(dot(n,normalize(vec3(-.42,.56,.71))),0.),up=n.y*.5+.5;
 vec3 l=vec3(1.,.56,.27)*sun*1.25+vec3(.74,.84,1.)*key*1.05+mix(vec3(.10,.10,.2),vec3(.42,.5,.85),up)*.62;vec3 col=vC*l;
 vec3 e=(.5-abs(vL))*vS;vec3 an=abs(n);float ed=1e3;if(an.x<.6)ed=min(ed,e.x);if(an.y<.6)ed=min(ed,e.y);if(an.z<.6)ed=min(ed,e.z);col+=(vC*.9+.05)*smoothstep(.09,.0,ed)*smoothstep(140.,20.,vZ)*uE*.42;
 float sp=pow(max(dot(reflect(-normalize(vec3(.62,.48,-.62)),n),v),0.),18.);col+=vec3(1.,.6,.3)*sp*.16;col+=vC*vG;float f=1.-exp(-uF*uF*vZ*vZ);gl_FragColor=vec4(mix(col,uFog,f),1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`});
 const M=new T.Mesh(geo,mk(1)),mir=new T.Mesh(geo,mk(-1));M.frustumCulled=mir.frustumCulled=false;S.add(M,mir);
 const floor=new T.Mesh(new T.PlaneGeometry(1400,1400),new T.MeshBasicMaterial({color:'#0e1638',transparent:true,opacity:.84}));floor.rotation.x=-Math.PI/2;S.add(floor);
 /* drifting dust */
 const dn=phone?260:700,dp=new Float32Array(dn*3);for(let i=0;i<dn;i++){dp[i*3]=(rnd(i)-.5)*150;dp[i*3+1]=rnd(i+999)*42;dp[i*3+2]=40-rnd(i+555)*120}
 const dg=new T.BufferGeometry();dg.setAttribute('position',new T.BufferAttribute(dp,3));
 const cv=document.createElement('canvas');cv.width=cv.height=32;const c2=cv.getContext('2d'),gr=c2.createRadialGradient(16,16,0,16,16,16);gr.addColorStop(0,'#fff');gr.addColorStop(1,'#fff0');c2.fillStyle=gr;c2.fillRect(0,0,32,32);
 const dust=new T.Points(dg,new T.PointsMaterial({size:.42,map:new T.CanvasTexture(cv),transparent:true,opacity:.5,color:'#ffd9a0',depthWrite:false,blending:T.AdditiveBlending}));S.add(dust);
 /* instance state: x y z sx sy sz r g b glow */
 const K=10,cur=new Float32Array(N*K),from=new Float32Array(N*K),to=new Float32Array(N*K),delay=new Float32Array(N),spin=new Float32Array(N);
 const perm=[...Array(N).keys()].sort((a,b)=>rnd(a+7)-rnd(b+7));for(let i=0;i<N;i++)spin[i]=(rnd(i+31)-.5)*7;
 let t0=-1e9,dur=1,arc=0,kind='';
 const heights=(d,lo=Math.min(...d),hi=Math.max(...d),p=(hi-lo)*.06)=>Array.from({length:COLS},(_,i)=>{const q=i/(COLS-1)*(d.length-1),k=Math.floor(q);return clamp((mix(d[k],d[k+1]??d[k],q-k)-lo+p)/(hi-lo+2*p||1))});
 const back=data.map(d=>heights(d));let gold=back[3];
 const set=(i,x,y,z,sx,sy,sz,c,g)=>{const o=i*K;to[o]=x;to[o+1]=y;to[o+2]=z;to[o+3]=sx;to[o+4]=sy;to[o+5]=sz;to[o+6]=c[0];to[o+7]=c[1];to[o+8]=c[2];to[o+9]=g};
 const cx=c=>c-(COLS-1)/2;
 function skyline(H=9,rest=1){for(let r=0;r<ROWS;r++)for(let c=0;c<COLS;c++){const i=r*COLS+c;
  if(!r){const h=gold[c]*H;set(i,cx(c),h/2,0,.8,Math.max(.03,h),.8,GOLD,.34);continue}
  const d=back[(3+r)%back.length],h=(1+d[(c+r*17)%COLS]*(6+r*.36)*(.75+rnd(r)*.5))*rest,k=.72+rnd(i)*.7;
  set(i,cx(c),h/2,-r*DZ-1.2,.8,Math.max(.01,h),.95,[NAVY[0]*k,NAVY[1]*k,NAVY[2]*k],rnd(i+3)>.985?2.4:.05);if(rnd(i+3)>.985){const o=i*K;to[o+6]=GOLD[0];to[o+7]=GOLD[1];to[o+8]=GOLD[2]}}}
 function plaza(n){for(let j=n;j<N;j++){const i=perm[j],r=i/COLS|0,c=i%COLS,k=.5+rnd(i)*.5,z=22-r*3.2,x=cx(c)*1.05,h=.1+rnd(i+77)*.22+Math.max(0,-z-26)*.09*rnd(i+5);set(i,x,h/2,z,.96,h,2.9,[NAVY[0]*k,NAVY[1]*k,NAVY[2]*k],.02)}}
 function coins(){const cell=.72,R0=4.35,cells=[];for(let a=-4;a<=4;a++)for(let b=-4;b<=4;b++)if(a*a+b*b<=R0*R0)cells.push([a,b]);const X=phone?5.2:8.5;let n=0;
  const coin=(x,y,c)=>cells.forEach(([a,b])=>set(perm[n++],x+a*cell,y,b*cell,cell*.98,.62,cell*.98,c,c==UP?.22:.12));coin(-X,.45,UP);for(let k=0;k<20;k++)coin(X,.45+k*.92,k%2?GOLD:GOLD.map(v=>v*.86));plaza(n);
  return[[-X,1.6,0,'1','what it earns in a year'],[X,20,0,'20','what you pay']]}
 const share=[14,43,27,16];
 function owners(){const p=2.15,cell=.94,cs=[GOLD,BLUE,PALE,GREY],lb=phone?['Founders','Indian funds','Foreign funds','Others']:['Founders and family','Indian institutions','Foreign institutions','Everyone else'],ps=phone?[[-5,5],[5,-4],[-5,-7],[5,8]]:[[-15.6,0],[-5.2,0],[5.2,0],[15.6,0]];let n=0;const L=[];
  share.forEach((m,g)=>{for(let q=0;q<m;q++){const l=q/9|0,a=q%3,b=(q%9)/3|0;for(let v=0;v<8;v++)set(perm[n++],ps[g][0]+(a-1)*p+((v&1)-.5)*cell,.98+l*p+((v>>1&1)-.5)*cell,ps[g][1]+(b-1)*p+((v>>2)-.5)*cell,cell*.98,cell*.98,cell*.98,cs[g],g==3?.06:.14)}L.push([ps[g][0],Math.ceil(m/9)*p+1,ps[g][1],m,lb[g]])});plaza(n);return L}
 function odd(){const c=.8,y0=8.4,X=phone?4.6:7.5;let n=0;for(let l=0;l<26;l++)for(let a=0;a<25;a++)set(perm[n++],X+(a%5-2)*c,y0+.5+l*c,((a/5|0)-2)*c,c*.95,c*.95,c*.95,UP,.14);
  for(let l=0;l<9;l++)for(let a=0;a<25;a++)set(perm[n++],-X+(a%5-2)*c,y0-.5-l*c,((a/5|0)-2)*c,c*.95,c*.95,c*.95,DOWN,.2);
  for(let q=0;q<44;q++)set(perm[n++],(q-21.5)*(phone?.42:.62),y0,2.3,.5,.09,.09,WHITE,2.2);plaza(n);
  return[[-X,y0+1.2,0,'−₹28,363 crore','from running the business'],[X,y0+21.8,0,'₹82,390 crore','net profit it reported']]}
 /* Simple: three pictures. Pro: a wall of numbers */
 function simple(){let n=0;const g=phone?7.4:13.5,Y=phone?[[-4.6,-3],[4.4,-9],[3.6,11]]:[[-g,0],[0,0],[g,0]];
  for(let k=0;k<20;k++)for(let a=-2;a<=2;a++)for(let b=-2;b<=2;b++)if(a*a+b*b<6)set(perm[n++],Y[0][0]+a*.9,.4+k*.62,Y[0][1]+b*.9,.88,.44,.88,k%2?GOLD:GOLD.map(v=>v*.86),.12);
  for(let i=0;i<100;i++){const lit=i<8,c=i%10,r=i/10|0;set(perm[n++],Y[1][0]+(c-4.5)*.86,.6+r*.86,Y[1][1],.78,.78,.78,lit?UP:NAVY.map(v=>v*1.9),lit?.3:.12)}
  const tw=(x,h,c)=>{for(let l=0;l<h;l++)for(let a=0;a<9;a++)set(perm[n++],Y[2][0]+x+(a%3-1)*.95,.55+l*.95,Y[2][1]+((a/3|0)-1)*.95,.9,.9,.9,c,.14)};tw(-2,9,BLUE);tw(2,4,GOLD);plaza(n);
  return phone?[[Y[0][0],13.2,Y[0][1],'₹20.25','for ₹1 of profit'],[Y[1][0],9.4,Y[1][1],'₹7.50','kept of every ₹100'],[Y[2][0],9.6,Y[2][1],'₹0.44','borrowed per ₹1']]:[[Y[0][0],13.4,0,'₹20.25','paid per ₹1 of profit'],[Y[1][0],9.6,0,'₹7.50','kept per ₹100 of sales'],[Y[2][0],9.8,0,'₹0.44','borrowed per ₹1 of owners’ money']]}
 function pro(){const nm=[['P/E','20.25'],['P/B','1.76'],['ROE','8.93%'],['Debt to equity','0.44'],['Net margin','7.5%'],['Operating margin','11.3%'],['Volatility','25.06%'],['Beta','1.15'],['Sharpe','−0.82'],['Sortino','−1.35'],['Max drawdown','−13.25%'],['Revenue growth','+9.7%'],['Profit growth','+16.0%'],['FCF margin','6.4%'],['Highest close','₹1,396'],['Lowest close','₹1,158'],['Best day','+11.6%'],['Up days','61 of 125'],['1 month','−10.6%'],['3 months','−0.9%']];
  const cs=phone?3:5,rs=4,w=phone?5.6:7.6,h=phone?4.2:4.5;let n=0;const L=[];for(let i=0;i<cs*rs;i++){const c=i%cs,r=i/cs|0,x=(c-(cs-1)/2)*w,y=2.6+(rs-1-r)*h,z=-Math.abs(c-(cs-1)/2)*-.9;set(perm[n++],x,y,z,w*.94,h*.92,.5,NAVY.map(v=>v*1.55),.1);set(perm[n++],x,y-h*.46,z+.3,w*.94,.1,.12,GOLD,1.1);L.push([x,y-h*.34,z+.4,nm[i][1],nm[i][0]])}plaza(n);return L}
 function go(k,opt={}){const now=clock();freeze(now);from.set(cur);kind=k;let L=[];
  if(k=='sky'){if(opt.row)gold=heights(opt.row);opt.sink?skyline(.5,.12):skyline();L=opt.ends?[[cx(6),gold[6]*9+1.2,0,opt.ends[0],''],[cx(COLS-7),gold[COLS-7]*9+1.2,0,opt.ends[1],'']]:[]}
  if(k=='flat'){if(opt.row)gold=heights(opt.row,opt.lo,opt.hi,0);skyline(opt.H,.004)}
  if(k=='coins')L=coins();if(k=='owners')L=owners();if(k=='odd')L=odd();if(k=='simple')L=simple();if(k=='pro')L=pro();
  arc=opt.arc??1;dur=opt.dur??1500;
  for(let i=0;i<N;i++){const r=i/COLS|0,c=i%COLS;delay[i]=opt.wave?Math.hypot(cx(c),r*DZ)*17:opt.cols?c*3.2:k=='flat'?0:k=='sky'?rnd(i)*500:clamp(to[i*K+1]/24)*650+rnd(i)*380}
  t0=now+(opt.wait||0);upload();return L}
 /* opening: one gold block, the rest under the floor */
 function seed(){skyline();for(let i=0;i<N;i++){const o=i*K;cur.set(to.subarray(o,o+K),o);cur[o+1]=0;cur[o+4]=.001}const o=(COLS>>1)*K;cur.set(to.subarray(o,o+K),o);cur[o+9]=1.1;from.set(cur);to.set(cur);t0=clock()-1e6;delay.fill(0);upload()}
 let hit=null;const ptr=new T.Vector2(),pS=new T.Vector2(),ray=new T.Raycaster(),pl=new T.Plane(new T.Vector3(0,1,0),0),hp=new T.Vector3();
 /* only called when a scene changes: work out where every block is right now, hand start and end to the shader */
 function freeze(t){for(let i=0;i<N;i++){const o=i*K,e=eio(clamp((t-t0-delay[i])/dur));for(let q=0;q<K;q++)cur[o+q]=from[o+q]+(to[o+q]-from[o+q])*e}}
 function upload(){for(let i=0;i<N;i++){const o=i*K,a=i*4,b=i*3;for(const [A,src,P,Q,X] of[[from,0,'aP','aS','aC'],[to,1,'bP','bS','bC']]){const p=at[P].array,s=at[Q].array,c=at[X].array;p[a]=A[o];p[a+1]=A[o+1];p[a+2]=A[o+2];p[a+3]=src?spin[i]:delay[i];s[b]=A[o+3];s[b+1]=A[o+4];s[b+2]=A[o+5];c[a]=A[o+6];c[a+1]=A[o+7];c[a+2]=A[o+8];c[a+3]=A[o+9]}}for(const n in at)at[n].needsUpdate=true;U.uD.value=dur;U.uA.value=arc}
 let lift=0;function blocks(t){U.uT.value=t-t0;lift+=((hit&&kind=='sky'?1:0)-lift)*.12;if(hit)U.uH.value.set(hit.x,hit.z,lift);else U.uH.value.z=lift<.01?0:lift}
 /* camera */
 const C={p:[0,2,14],l:[0,1,0],o:[0,0],d:0},A={...C},B={...C};let c0=-1e9,cd=1,ce=eio;
 const views=()=>phone?{open:{p:[1.5,2.2,11],l:[0,1.2,0],o:[0,.12],d:0},sky:{p:[-20,26,74],l:[2,3,-14],o:[0,.16],d:1},coins:{p:[-10,15,64],l:[0,8.5,0],o:[0,.12],d:1},owners:{p:[-7,31,62],l:[1,3.2,0],o:[0,.12],d:1},odd:{p:[9,16,98],l:[0,15,0],o:[0,.12],d:1},simple:{p:[-7,22,60],l:[0,4.6,0],o:[0,.12],d:1},pro:{p:[-5,14,60],l:[0,9,0],o:[0,.17],d:.7},home:{p:[-6,12,56],l:[-7,3,-20],o:[0,-.24],d:.7}}
  :{open:{p:[2.4,2.3,11],l:[-1,1.4,0],o:[.1,.05],d:0},sky:{p:[19,25,96],l:[4,3,-10],o:[0,.13],d:.8},coins:{p:[-13,13,50],l:[0,9.6,0],o:[.15,.03],d:1},owners:{p:[-15,17,45],l:[0,5,0],o:[.13,.12],d:1},odd:{p:[15,13,68],l:[0,15,0],o:[.15,.03],d:1},simple:{p:[15,11,54],l:[0,6.6,0],o:[.13,.1],d:.8},pro:{p:[-14,12,49],l:[0,9.6,0],o:[.205,.13],d:.7},home:{p:[-13,10,47],l:[-2,5.5,-24],o:[.1,-.15],d:.9}};
 function fly(v,ms=2300,w=0){const n=typeof v=='string'?views()[v]:v;Object.assign(A,{p:[...C.p],l:[...C.l],o:[...C.o],d:C.d});Object.assign(B,n);c0=clock()+w;cd=ms}
 const V=new T.Vector3();
 function camera(t){const k=eio(clamp((t-c0)/cd));for(const q of['p','l','o'])C[q]=A[q].map((v,i)=>mix(v,B[q][i],k));C.d=mix(A.d,B.d,k);
  pS.lerp(ptr,.06);const a=(Math.sin(t/5200)*.1+pS.x*.09)*C.d,x=C.p[0]-C.l[0],z=C.p[2]-C.l[2],c=Math.cos(a),s=Math.sin(a);
  cam.position.set(C.l[0]+x*c-z*s,C.p[1]+(Math.sin(t/3700)*.8+pS.y*2.2)*C.d,C.l[2]+x*s+z*c);cam.lookAt(...C.l);const w=innerWidth,h=innerHeight;cam.setViewOffset(w,h,-C.o[0]*w,C.o[1]*h,w,h);cam.updateMatrixWorld();sky.position.copy(cam.position);const ds=cam.position.length();U.uF.value=.0056*Math.min(1,(105/ds)**2)}
 /* a head-on view where the gold row sits exactly on the 2D chart */
 function head(r){const ppu=r.w/(COLS-1),d=innerHeight/ppu/(2*TAN);return{v:{p:[(innerWidth/2-r.x-r.w/2)/ppu,(r.y+r.h-innerHeight/2)/ppu,d+.4],l:[(innerWidth/2-r.x-r.w/2)/ppu,(r.y+r.h-innerHeight/2)/ppu,0],o:[0,0],d:0},H:r.h/ppu}}
 function project(p){V.set(p[0],p[1],p[2]).project(cam);return[(V.x+1)/2*innerWidth,(1-V.y)/2*innerHeight,V.z<1]}
 /* quality levels: 0 weakest phones and old laptops, 3 good graphics chips */
 function setCam(v){const n=typeof v=='string'?views()[v]:v;for(const X of[A,B,C])Object.assign(X,{p:[...n.p],l:[...n.l],o:[...n.o],d:n.d})}
 let comp=null,lv=still?2:1;const PR=[.72,1,1.5,1.75];
 function size(){const was=phone;phone=small();const w=innerWidth,h=innerHeight;R.setPixelRatio(lv?Math.min(PR[lv],devicePixelRatio||1):PR[0]);R.setSize(w,h,false);cam.aspect=w/h;cam.updateProjectionMatrix();mir.visible=lv>0;floor.material.opacity=lv?.84:1;dust.visible=lv>0;U.uE.value=lv?1:.6;
  if(lv>2){if(!comp){comp=new T.EffectComposer(R,new T.WebGLRenderTarget(4,4,{type:T.HalfFloatType,samples:4}));comp.addPass(new T.RenderPass(S,cam));comp.addPass(new T.UnrealBloomPass(new T.Vector2(w/2,h/2),.3,.6,.95));comp.addPass(new T.OutputPass())}comp.setPixelRatio(R.getPixelRatio());comp.setSize(w,h)}else comp=null;return was!=phone}
 /* time a few real frames before anything is shown, then pick a level */
 function measure(){const g=R.getContext(),px=new Uint8Array(4),one=()=>{const a=performance.now();camera(clock());R.render(S,cam);g.readPixels(0,0,1,1,g.RGBA,g.UNSIGNED_BYTE,px);return performance.now()-a};one();one();const ms=Math.min(one(),one(),one());lv=ms>15?0:ms>6||phone&&ms>4?1:ms>2.6||phone?2:3;size();return ms}
 let fake=0;const clock=()=>still?fake:performance.now();let run=false,last=0,slowN=0,cnt=0;
 function render(t){if(kind=='sky'&&ptr.on){ray.setFromCamera({x:ptr.x-0,y:ptr.y},cam);hit=ray.ray.intersectPlane(pl,hp)}else hit=null;
  camera(t);blocks(t);dust.rotation.y=t/90000;dust.position.y=Math.sin(t/6000);comp?comp.render():R.render(S,cam);onFrame&&onFrame(t,project)}
 let lt=0;function loop(t){if(!run)return;requestAnimationFrame(loop);const dt=t-last;last=t;cnt++;if(cnt>30&&dt<400&&!document.hidden){slowN=Math.max(0,slowN+(dt>27?1:-.6));if(slowN>28){slowN=0;cnt=0;if(lv){lv--;size()}else if(dt>60&&onSlow){run=false;onSlow();return}}}render(performance.now())}
 addEventListener('pointermove',e=>{ptr.set(e.clientX/innerWidth*2-1,1-e.clientY/innerHeight*2);ptr.on=e.pointerType=='mouse'});document.addEventListener('pointerleave',()=>ptr.on=false);
 size();seed();setCam('sky');const ms=still?0:measure();
 return{ms,get level(){return lv},setLevel(v){lv=v;size()},go,fly,head,seed,size,setCam,start(){if(run||still)return;run=true;last=performance.now();cnt=0;requestAnimationFrame(loop)},stop(){run=false},step(t){fake=t;render(t)},tick(t){fake=t},clock}}
