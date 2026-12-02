// Each pattern follows its own spar, including the axial offset between the links.
function drawClothWings(frame, patterns, poly, line, direction) {
 const parts=Object.fromEntries(frame.parts.map(part=>[part.name,part]));
 for(const side of ['R','L'])for(const [i,name] of ['inner_spar','outer_spar'].entries()){
  const {p,q}=parts[side+'/'+name], length=Math.hypot(q[1]-p[1],q[2]-p[2]);
  const uy=(q[1]-p[1])/length,uz=(q[2]-p[2])/length,sign=Math.sign(uy);
  const at=([u,v])=>direction ? [p[0]+direction*v,p[1]+uy*u,p[2]+uz*u] : [p[0]+Math.sign(p[0])*2.2,p[1]+uy*u+sign*uz*v,p[2]+uz*u-sign*uy*v];
  const {outline,lines}=patterns[i], points=outline.map(at);
  poly(points,i?'rgba(97,69,118,.86)':'rgba(75,54,93,.88)');
  for(let j=0;j<points.length;j++)line(points[j],points[(j+1)%points.length],'#b08ebc',.9);
  for(const [a,b] of lines)line(at(a),at(b),'#dfc8e7',1.25);
 }
}
