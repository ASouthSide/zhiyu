// All covers are drawn locally. Coordinates are in the 1000 × 260 reference frame.
export const palettes = {
  lake: ['远山晴湖','#7fa9fa','#b5ccff','#ffd1ac','#fff3c6','#f9c7b0','#c6baeb','#91a2e4','#6c87d0','#4269b4','#2a4c93','#1d3879','#12275b','#a1ceff','#558fdd'],
  pine: ['雨后青岚','#7ac3d9','#c3e2e6','#fceac7','#fff8dc','#f6deae','#b3cfc7','#81b8bb','#549ca8','#31798a','#235971','#153f54','#0d3044','#add7dc','#5ca7ac'],
  dusk: ['暮色余晖','#ba90d6','#f0b1bd','#ffc784','#ffedab','#ff976b','#e99891','#c67d91','#986794','#734e87','#573c74','#413462','#31254d','#f1abcd','#bd7399'],
  frost:['雪野清晨','#89accb','#c5e0f9','#f3ebee','#fff7f2','#eac9c7','#c5cddd','#9db7d0','#7d9dc3','#5a7ea7','#385d84','#26496d','#183553','#cce4f2','#88b5de']
};
export const scenes = {},sceneThumbs={};
export function thumbnail(n){
  if(!Object.hasOwn(palettes,n.cover))return rgbaCover(n.cover)?n.cover:'';
  if(!sceneThumbs[n.cover])landscape(n.cover,true);
  return sceneThumbs[n.cover];
}
export function landscape(name,previewOnly=false){
  if (scenes[name]) return scenes[name];
  const colors = palettes[name] || palettes.lake;
  const canvas=document.createElement('canvas');
  const scale=previewOnly ? 0.6 : 2.2;
  canvas.width=Math.round(1000*scale); canvas.height=Math.round(260*scale);
  const c=canvas.getContext('2d',{willReadFrequently:true});
  c.scale(scale,scale);
  let state = [127,84,219,82][Object.keys(palettes).indexOf(name)] || 127;
  const rnd=()=> (state=(1664525*state+1013904223)>>>0)/4294967296;
  const mix=(a,b,t)=>a+(b-a)*t;
  function grad(y,h,...stops){
    const g=c.createLinearGradient(0,y,0,h);
    stops.forEach((v,i)=>g.addColorStop(i/(stops.length-1),v));
    return g;
  }
  function circle(x,y,r,col) {
    c.beginPath(); c.arc(x,y,r,0,Math.PI*2); c.fillStyle=col; c.fill();
  }
  function poly(points,color) {
    c.fillStyle=color; c.beginPath();
    for (const [x,y] of points) c.lineTo(x,y);
    c.closePath(); c.fill();
  }
  const sun = {lake:643,pine:422,dusk:576,frost:363}[name];
  const sy=name==='dusk'?105:name==='lake'?77:86;
  c.fillStyle=grad(0,149,colors[1],colors[2],colors[3]); c.fillRect(0,0,1000,260);
  const glow=c.createRadialGradient(sun,sy,20,sun,sy,360);
  glow.addColorStop(0,colors[3]); glow.addColorStop(.4,colors[3]+'77'); glow.addColorStop(1,colors[3]+'00');
  c.fillStyle=glow; c.fillRect(0,0,1000,220);
  circle(sun,sy,name==='lake'?34:32,colors[4]);
  // Wind-swept bands of thin clouds
  for (let i=0;i<24;i++){
    let x=rnd()*1100-100,y=rnd()*110+5,w=18+rnd()*118;
    for(let j=0;j<5;j++){
      const x0=x+w*rnd()*.6, y0=y+8*rnd(),w0=w*(.25+.65*rnd()), h=.7+rnd()*3.2;
      c.globalAlpha=.09+rnd()*.25;
      c.fillStyle=colors[4];
      c.beginPath(); c.moveTo(x0,y0);
      c.bezierCurveTo(x0+w0*.6,y0-h*1.2,x0+w0*.28,y0-h*2.3,x0+w0,y0-h);
      c.bezierCurveTo(x0+w0*.71,y0-h*.9,x0+w0*.38,y0+h*.5,x0,y0); c.fill();
    }
  }
  c.globalAlpha=1;
  // Subdivide the ridge lines with successively smaller variations.
  function ridge(anchors,depth){
    const lines=[];
    function sub(a,b,s){
      if (b[0]-a[0]<1.2){lines.push(a); return;}
      const f=.4+rnd()*.2;
      const m=[mix(a[0],b[0],f),mix(a[1],b[1],f)+(rnd()-.5)*s];
      sub(a,m,s*.58);sub(m,b,s*.58);
    }
    anchors.slice(1).forEach((p,i)=>sub(anchors[i],p,depth*Math.min(1,(p[0]-anchors[i][0])/40)));
    lines.push(anchors.at(-1)); return lines;
  }
  function tree(x,y,h,col){
    const w=h*(.115+rnd()*.132), dx=(rnd()-.5)*h*.09;
    c.fillStyle=col;
    c.fillRect(x-h*.012,y-h*.9,h*.024,h*.91);
    const p=[[x+dx,y-h]];
    const right=[];
    const N=Math.ceil(5+h*.15);
    for (let i=1; i<=N; i++){
      const f=i/N, spread=w*(.19+.81*f);
      for(let s of [-1,1]){
        const x0=x+dx*(1-f), y0=y-h+h*.92*f;
        const ps=s===1?right:p;
        ps.push([x0+s*spread*(.48+.67*rnd()), y0+h*rnd()*.036],
          [x0+s*spread*(.15+.55*rnd()), y0-h*(.025+.066*rnd())]);
      }
    }
    poly(p.concat(right.reverse()),col);
  }
  function range(path,base,color,rough,pines=0,facets=false){
    const line=ridge(path,rough);
    poly([...line,[line.at(-1)[0],base],[line[0][0],base]],color);
    if (facets){
      c.save(); c.clip();
      for(let j=2;j<line.length-30;){
        const [x,y]=line[j], n=Math.floor(6+rnd()*34);
        const t=rnd()>.45;
        c.globalAlpha=.04+rnd()*.13;
        poly([...line.slice(j,j+n+1),[x+(t?-1:1)*(30+rnd()*70),y+25+rnd()*54],[x-8,y+8]], t?colors[3]:colors[8]);
        j+=n;
      }
      c.restore();
    }
    if(pines){
      line.forEach(([x,y])=>{
        if (rnd()>.6) return;
        const h=pines*(.15+rnd()**2*.9)*(.9+.35*Math.cos(x/19));
        tree(x, Math.min(base,y+h*.20),h,color);
      });
    }
    return line;
  }
  range([[0,86],[83,77],[154,55],[250,101],[354,68],[403,93],[456,81],[527,110],[563,100],[594,118],[716,92],[744,96],[834,46],[926,81],[1000,64]],185,grad(60,156,colors[6],colors[3]),17,0,true);
  range([[0,67],[128,96],[195,90],[244,119],[289,100],[317,106],[393,75],[455,111],[508,99],[555,128],[601,136],[690,111],[723,120],[781,98],[832,84],[907,57],[1000,90]],186,grad(80,175,colors[7],colors[6]),12,0,true);
  range([[0,47],[34,61],[78,53],[108,66],[162,73],[247,119],[325,120],[398,151],[470,126],[521,153],[627,162],[715,130],[741,135],[786,113],[830,122],[930,71],[1000,58]],187,grad(87,196,colors[8],colors[7]),12,2);
  range([[0,103],[94,71],[182,124],[227,109],[331,157],[394,155],[421,163],[489,175],[545,177],[639,160],[695,167],[784,135],[830,123],[892,139],[1000,77]],186,grad(110,191,colors[9],colors[8]),12,4);
  c.fillStyle=grad(183,260,colors[13],colors[14]);c.fillRect(0,183,1000,78);
  let light=c.createRadialGradient(sun,174,3,sun,174,286);
  light.addColorStop(0,colors[3]);light.addColorStop(.27,colors[3]+'a3');light.addColorStop(1,colors[13]+'00');
  c.fillStyle=light;c.fillRect(0,183,1000,77);
  for(let i=0;i<700;i++){
    const x=100+rnd()*800,y=183+rnd()*78,z=(y-183)/78;
    c.globalAlpha=.05+.45*rnd();
    c.fillStyle= rnd()>.47 ? colors[4] : colors[7];
    c.fillRect(x,y,2+(1+z)*rnd()*29,.2+.6*rnd());
  }
  for(let i=0;i<140;i++){
    const y=183+rnd()*78, x=sun-10+(rnd()-.5)*(.7+rnd())*(30+(y-183)*1.55);
    c.globalAlpha=.15+rnd()*.75; c.fillStyle=colors[4];
    c.fillRect(x,y,rnd()*22,.35+rnd()*1.1);
  }
  c.globalAlpha=1;
  function coast(path,y,color,rough,h){
    c.save();
    c.globalAlpha=.2;
    poly([...path.map(([x,v])=>[x,y+(y-v)*.42]),[path.at(-1)[0],y],[path[0][0],y]],color);
    c.restore();
    range(path.map(([x,v])=>[x,Math.min(y-1,v)]),y,color,rough,h);
    c.fillStyle=color; c.fillRect(path[0][0],y-1.8,path.at(-1)[0]-path[0][0],1.8);
  }
  coast([[0,82],[70,104],[133,94],[198,136],[266,158],[317,151],[409,186],[486,191]],192,grad(90,192,colors[10],colors[9]),8,8);
  coast([[635,190],[715,181],[747,166],[790,161],[875,122],[941,112],[1000,72]],191,grad(125,192,colors[10],colors[9]),9,8);
  coast([[691,207],[790,180],[808,179],[876,150],[924,144],[1000,96]],208,colors[10],8,14);
  coast([[0,110],[82,138],[143,140],[213,171],[252,174],[320,200],[382,204]],205,colors[10],10,12);
  coast([[0,129],[66,140],[120,164],[203,202],[242,210],[280,220],[320,223]],224,colors[11],7,18);
  coast([[779,239],[837,220],[911,190],[972,153],[1000,130]],240,colors[11],9,25);
  for (const k of [1,-1]){
    c.save();if(k===-1){c.translate(1000,0);c.scale(-1,1)}
    const col=colors[12];
    range([[0,164],[60,195],[122,235],[194,252],[243,264]],270,col,6,16);
    for(let i=0;i<48;i++){
      const x=rnd()*170; tree(x,182+x*.5,10+rnd()**2*(1-x/195)*73,col);
    }
    for (const [x,h] of [[12,112],[34,79],[47,134],[73,66],[91,94],[132,54]]){
      tree(x,200+x*.5,h*(.76+rnd()*.49),col);
    }
    c.restore();
  }
  // A small boat in the basin and distant birds
  c.save();c.translate(sun>500?540:535,222);c.scale(1.2,1.2);
  c.globalAlpha=.35;
  poly([[-6,3],[9,3],[3,17]],colors[4]);c.fillStyle=colors[9];c.fillRect(-10,4,18,1.1);
  c.globalAlpha=1;
  poly([[-12,0],[13,-1],[8,2],[-8,2]],colors[11]);
  c.fillStyle=colors[10];c.fillRect(.3,-33,.85,33);
  poly([[1.1,-33],[7.8,-31],[1.1,-29]],'#fda263');
  poly([[0,-30],[0,-2],[-10,-2]],'#fff9e7');
  poly([[1.7,-24],[10,-3],[1.7,-3]],colors[4]);
  c.restore();
  for(const [x,y,scale] of [[462,51,.95],[489,40,.72],[508,57,.53],[437,61,.53],[469,73,.38]]){
    c.save();c.translate(x,y);c.scale(scale,scale);c.rotate((rnd()-.5)*.6);
    c.fillStyle=colors[11];c.beginPath(); c.moveTo(-9,-3); c.quadraticCurveTo(-4,-3,0,0); c.quadraticCurveTo(3,-4,10,-4); c.quadraticCurveTo(5,-3,0,2.2); c.quadraticCurveTo(-5,-2,-9,-3);c.fill();c.restore();
  }
  const pixels = c.getImageData(0,0,canvas.width,canvas.height);
  for(let i=0;i<pixels.data.length;i+=4){
    const grain=(rnd()+rnd()-1)*12;
    for(let j=0;j<3;j++) pixels.data[i+j]+=grain;
  }
  c.putImageData(pixels,0,0);
  const thumb=document.createElement('canvas');
  thumb.width=256;thumb.height=132;
  const ctx=thumb.getContext('2d');
  ctx.imageSmoothingQuality='high';
  ctx.drawImage(canvas,canvas.width/4,0,canvas.width/2,canvas.height,0,0,256,132);
  sceneThumbs[name]=thumb.toDataURL('image/jpeg',.88);
  if(previewOnly)return sceneThumbs[name];
  return scenes[name]=canvas.toDataURL('image/jpeg',.94);
}
