
  (() => {
    'use strict';
    const HTML_SOURCE='<!doctype html>\n'+document.documentElement.outerHTML;
    const $ = id => document.getElementById(id);
    try {
      if (!window.THREE) throw new Error('3D引擎未能加载。');
      const canvas = $('scene');
      const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.05;
      const scene = new THREE.Scene();
      scene.background = new THREE.Color('#78a6a6');
      scene.fog = new THREE.Fog('#78a6a6', 78, 150);
      const camera = new THREE.OrthographicCamera(-20, 20, 15, -15, .1, 180);
      const cameraOffset = new THREE.Vector3(23, 39, 27);
      const cameraTarget = new THREE.Vector3(0, .45, 0);
      const ambient=new THREE.HemisphereLight('#fff8de', '#71958f', 2.1);scene.add(ambient);
      const sun = new THREE.DirectionalLight('#fff1cf', 2.7);
      sun.position.set(-12, 30, 12);
      sun.castShadow = true;
      sun.shadow.mapSize.set(2048, 2048);
      Object.assign(sun.shadow.camera, { left: -39, right: 39, top: 38, bottom: -38, near: 1, far: 100 });
      sun.shadow.normalBias = .035;
      sun.shadow.bias = -.00015;
      sun.shadow.radius = 3;
      scene.add(sun);
      const mat = (color, roughness = .85) => new THREE.MeshStandardMaterial({ color, roughness });
      const palette = {
        sand: mat('#d8d2ae'), edge: mat('#a5ad96'), cream: mat('#ece9d3'), yellow: mat('#e3ad3f'),
        gold: mat('#c88c2d'), navy: mat('#284e50'), trousers: mat('#426b66'), boots: mat('#283e3d'),
        skin: mat('#dba381'), hair: mat('#514333'), black: mat('#263a35'), white: mat('#f6edd3'),
        rock: mat('#89998f'), grass: mat('#799783'), red: mat('#b36f58'),
        lawn:mat('#8e9f73'), cliff:mat('#8d8c79'), path:mat('#b2a487'),
        wood:mat('#92704d'), lightWood:mat('#c39b67'), darkWood:mat('#68543f'),
        pine:mat('#3e6552'), pineLight:mat('#597c5b'), stoneLight:mat('#9a9b84'),
        roof:mat('#8f6250'), wall:mat('#cfc4a1'), beach:mat('#d5c19b'), blue:mat('#4c6b6d')
      };
      function mesh(geometry, material, parent, x=0, y=0, z=0) {
        const object = new THREE.Mesh(geometry, material);
        object.position.set(x,y,z);
        object.castShadow = true;
        object.receiveShadow = true;
        parent.add(object);
        return object;
      }
      const box = (w,h,d,m,p,x=0,y=0,z=0) => mesh(new THREE.BoxGeometry(w,h,d),m,p,x,y,z);
      const cylinder = (rt,rb,h,n,m,p,x=0,y=0,z=0) => mesh(new THREE.CylinderGeometry(rt,rb,h,n),m,p,x,y,z);
      const ball = (r,m,p,x=0,y=0,z=0) => mesh(new THREE.SphereGeometry(r,16,12),m,p,x,y,z);

      // 保留初版Demo的地图朝向；镜头和地图分别编辑。
      const island=new THREE.Group();
      island.rotation.y=0;
      scene.add(island);
      const editable=[],editIds=new Map(),sequence={};
      const originalCamera={yaw:Math.atan2(23,27)*180/Math.PI,pitch:Math.atan2(39,Math.hypot(23,27))*180/Math.PI,viewHeight:24,targetX:0,targetZ:0};
      let layoutCamera={...originalCamera};
      const editor={open:false,selected:null,drag:null,undo:[],redo:[],pending:null};
      let viewport={left:0,top:0,width:innerWidth,height:innerHeight};
      function register(object,id,name,kind='object'){
        object.name=name;object.userData.editorId=id;object.userData.editorKind=kind;
        editable.push(object);editIds.set(id,object);return object;
      }
      function autoRegister(object,type,name){const n=sequence[type]=(sequence[type]||0)+1;return register(object,type+'-'+n,name+' '+n);}
      function attachObjects(group,objects){island.updateMatrixWorld(true);for(const object of objects)group.attach(object);}
      function captureGroup(id,name,kind,start,x=0,z=0){
        const objects=island.children.slice(start),group=new THREE.Group();group.position.set(x,0,z);island.add(group);attachObjects(group,objects);return register(group,id,name,kind);
      }
      const water=mesh(new THREE.PlaneGeometry(260,260),mat('#66999d'),scene,0,-.86,0);
      water.rotation.x=-Math.PI/2;water.castShadow=false;
      // 全部轮廓使用同一套XZ坐标：显示、入口高亮和移动边界共享这些数据。
      let randomSeed=78131;
      function random(){randomSeed=(Math.imul(randomSeed,1664525)+1013904223)|0;return(randomSeed>>>0)/4294967296;}
      function smoothContour(points,steps=4){const c=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(p[0],0,p[1])),true,'catmullrom',.38);return Array.from({length:points.length*steps},(_,i)=>{const p=c.getPoint(i/(points.length*steps));return[p.x,p.z];});}
      function polygonShape(points){const s=new THREE.Shape();points.forEach(([x,z],i)=>i?s.lineTo(x,-z):s.moveTo(x,-z));s.closePath();return s;}
      function polygonSurface(points,material,parent=island,y=.02){const m=mesh(new THREE.ShapeGeometry(polygonShape(points)),material,parent,0,y,0);m.rotation.x=-Math.PI/2;m.castShadow=false;return m;}
      function polygonInfo(x,z,points){
        let inside=false,best=Infinity,px=0,pz=0,nx=0,nz=0,area=0;
        for(let i=0,j=points.length-1;i<points.length;j=i++){
          const a=points[j],b=points[i],ex=b[0]-a[0],ez=b[1]-a[1];area+=a[0]*b[1]-b[0]*a[1];
          if((a[1]>z)!==(b[1]>z)&&x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])inside=!inside;
          const length2=ex*ex+ez*ez;if(length2<1e-12)continue;const t=THREE.MathUtils.clamp(((x-a[0])*ex+(z-a[1])*ez)/length2,0,1),qx=a[0]+t*ex,qz=a[1]+t*ez,d=(x-qx)**2+(z-qz)**2;
          if(d<best){best=d;px=qx;pz=qz;const length=Math.sqrt(length2);nx=-ez/length;nz=ex/length;}
        }
        if(area<0){nx=-nx;nz=-nz;}return{inside,distance:Math.sqrt(best),x:px,z:pz,nx,nz};
      }
      const coast=smoothContour([[-19,-10],[-21,-14],[-18,-18],[-14,-19],[-10,-22],[-5,-23],[0,-21.7],[5,-22.8],[11.8,-21],[15,-18.5],[17.7,-15],[18.4,-10],[20,-6],[19.1,-1],[21,3.2],[20.7,7],[18,10.5],[15.8,13],[12,15],[7,15.8],[3,15],[0,13.1],[-3,12],[-5.8,10.5],[-8.5,10.3],[-12,11.8],[-15.8,12],[-18.2,9.6],[-19,6],[-20,3],[-18.5,-.5],[-19.3,-4.8]],5);
      const walkOutline=smoothContour([[-18.3,-9.5],[-16.7,-12.3],[-13,-12.9],[-9,-12.2],[-5,-12.6],[0,-12.1],[5,-12.4],[10,-11.8],[15,-11.7],[17.3,-9.5],[17.4,-6],[18.2,-2],[18.6,2],[19.2,6],[16.8,9.5],[14.8,11.9],[11.3,13.6],[7,14.1],[3.3,13.6],[.4,11.9],[-3,10.8],[-6,9.35],[-9,9.2],[-12,10.25],[-15.3,10.5],[-17.2,8.3],[-17.7,5],[-18.5,2],[-17.2,-1],[-18,-4.5]],4);
      const sandCoast=smoothContour([[2.5,6.2],[4,3.1],[7,1.7],[11.7,2.2],[15.4,3.4],[18.7,5.1],[20.3,7.1],[17.8,10.4],[15.5,12.8],[11.8,14.8],[7,15.5],[3.1,14.7],[1.3,11.3]],5);
      const landMaterial=new THREE.MeshStandardMaterial({vertexColors:true,roughness:1});
      const land=polygonSurface(coast,landMaterial,island,0),landColors=[];
      for(let i=0;i<land.geometry.attributes.position.count;i++){const x=land.geometry.attributes.position.getX(i),z=-land.geometry.attributes.position.getY(i),n=Math.sin(x*.39+z*.23)*.03+Math.cos(z*.47)*.018,c=new THREE.Color('#879570');c.offsetHSL(n*.25,n*.2,n);landColors.push(c.r,c.g,c.b);}
      land.geometry.setAttribute('color',new THREE.Float32BufferAttribute(landColors,3));
      function coastRibbon(innerScale,outerScale,innerY,outerY,waterBand=false,outline=coast){
        const positions=[],colors=[];
        for(let i=0;i<outline.length;i++){
          const a=outline[i],b=outline[(i+1)%outline.length];
          const sandy=a[0]>1&&a[1]>6,inner=sandy?1+(innerScale-1)*2.1:innerScale,outer=sandy?1+(outerScale-1)*2.1:outerScale;
          const vertices=[[a[0]*inner,innerY,a[1]*inner],[a[0]*outer,outerY,a[1]*outer],[b[0]*inner,innerY,b[1]*inner],[b[0]*inner,innerY,b[1]*inner],[a[0]*outer,outerY,a[1]*outer],[b[0]*outer,outerY,b[1]*outer]];
          const c=new THREE.Color(waterBand?'#82b3aa':sandy?'#c4b28f':'#7e8277');c.offsetHSL(0,0,Math.sin(i*1.9)*.035);
          for(let j=0;j<vertices.length;j++){positions.push(...vertices[j]);colors.push(c.r,c.g,c.b);if(waterBand)colors.push([1,0,1,1,0,0][j]);}
        }
        const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));g.setAttribute('color',new THREE.Float32BufferAttribute(colors,waterBand?4:3));g.computeVertexNormals();
        const m=waterBand?new THREE.MeshBasicMaterial({vertexColors:true,transparent:true,opacity:.35,side:THREE.DoubleSide,depthWrite:false}):new THREE.MeshStandardMaterial({vertexColors:true,roughness:1,side:THREE.DoubleSide});
        const object=mesh(g,m,island);object.castShadow=!waterBand;return object;
      }
      coastRibbon(1,1.025,0,-.52);coastRibbon(1.025,1.06,-.52,-1.2);coastRibbon(1.06,1.19,-1.105,-1.105,true);
      polygonSurface(sandCoast,palette.beach,island,.012);
      const waterUniforms={time:{value:0},dark:{value:new THREE.Color('#4b7d87')},light:{value:new THREE.Color('#6f9b9f')}};
      water.position.y=-1.15;water.material=new THREE.ShaderMaterial({uniforms:waterUniforms,vertexShader:'varying vec3 worldPoint; void main(){vec4 p=modelMatrix*vec4(position,1.0);worldPoint=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}',fragmentShader:'uniform float time; uniform vec3 dark; uniform vec3 light; varying vec3 worldPoint; void main(){vec2 p=worldPoint.xz;float a=sin(p.x*.21+p.y*.14+time*.13);float b=sin(p.x*.8-p.y*.43+time*.3)*sin(p.y*.63+time*.18);float sheen=pow(max(0.,sin(p.x*.93+p.y*1.45+time*.22)),24.)*smoothstep(.55,.95,sin(p.x*.37-p.y*.28))*.009;gl_FragColor=vec4(mix(dark,light,.29+a*.045+b*.018)+sheen,1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}'});
      const foamMaterial=new THREE.LineBasicMaterial({color:'#dce7dc',transparent:true,opacity:.57});
      function foamLine(points,parent=island){const curve=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p)));const g=new THREE.BufferGeometry().setFromPoints(curve.getPoints(28));parent.add(new THREE.Line(g,foamMaterial));}
      for(let i=4;i<coast.length;i+=15){const points=[];for(let j=0;j<8;j++){const p=coast[(i+j)%coast.length],scale=p[0]>1&&p[1]>6?1.137:1.065;points.push([p[0]*scale,-1.08,p[1]*scale]);}foamLine(points);}
      for(const [x,z,a]of[[-26,-2,.2],[-23,10,.4],[24,11,.5],[8,21,-.1],[-15,-24,.3]]){foamLine([[x-2,-1.1,z],[x,-1.1,z+a],[x+2.2,-1.1,z+.1]]);}
      function rock(x,z,sx,sy,sz,m=palette.rock){const o=mesh(new THREE.DodecahedronGeometry(1,0),m,island,x,sy*.25,z);o.scale.set(sx,sy,sz);o.rotation.set(.08*Math.sin(x),x*.43+z*.19,.12*Math.cos(z));return autoRegister(o,'rock','海蚀岩');}
      function pine(x,z,s=1){
        const group=new THREE.Group();group.position.set(x,0,z);island.add(group);
        const trunk=cylinder(.12*s,.19*s,1.2*s,7,palette.darkWood,group,-.07*s,.58*s,0);trunk.rotation.z=.12;
        cylinder(0,1.05*s,2.05*s,7,palette.pine,group,-.19*s,1.75*s,0);
        cylinder(0,.76*s,1.82*s,7,palette.pineLight,group,-.37*s,2.53*s,.04*s);
        group.rotation.y=.1*Math.sin(x);return autoRegister(group,'tree','海岛松');
      }
      function shrub(x,z,s=.45){const o=mesh(new THREE.IcosahedronGeometry(s,0),palette.pineLight,island,x,s*.48,z);o.scale.set(1.35,.7,1);return autoRegister(o,'shrub','沿岸灌木');}
      function ridge(x,z,rx,rz,height){
        const positions=[],colors=[],n=12,rings=[];
        for(const [radius,h]of[[1,0],[.66,.35],[.29,.73]]){const ring=[];for(let i=0;i<n;i++){const a=i/n*Math.PI*2,f=.85+random()*.26;ring.push([x+Math.cos(a)*rx*radius*f,height*h*(.85+random()*.25),z+Math.sin(a)*rz*radius*f]);}rings.push(ring);}
        const triangle=(a,b,c)=>{for(const v of[a,b,c]){positions.push(v[0]-x,v[1],v[2]-z);const t=v[1]/height,color=new THREE.Color(t>.55?'#858b7d':'#70806a');color.offsetHSL(0,0,(random()-.5)*.055);colors.push(color.r,color.g,color.b);}};
        for(let r=0;r<2;r++)for(let i=0;i<n;i++){const j=(i+1)%n;triangle(rings[r][i],rings[r+1][i],rings[r][j]);triangle(rings[r][j],rings[r+1][i],rings[r+1][j]);}
        const peak=[x+rx*.1,height,z-rz*.12];for(let i=0;i<n;i++)triangle(rings[2][i],peak,rings[2][(i+1)%n]);
        const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));g.computeVertexNormals();
        return autoRegister(mesh(g,new THREE.MeshStandardMaterial({vertexColors:true,roughness:1,side:THREE.DoubleSide}),island,x,0,z),'ridge','北侧岩脊');
      }
      function roof(w,d,rise,m,p,x,y,z){const v=[[-w/2,0,-d/2],[w/2,0,-d/2],[-w/2,0,d/2],[w/2,0,d/2],[-w/2,rise,0],[w/2,rise,0]],faces=[0,4,1,1,4,5,2,3,4,3,5,4,0,2,4,1,5,3],vertices=[];for(const i of faces)vertices.push(...v[i]);const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));g.computeVertexNormals();return mesh(g,m,p,x,y,z);}
      function crate(p,x,z,s=.8,y=0){const g=new THREE.Group();g.position.set(x,y,z);p.add(g);box(s,s,s,palette.lightWood,g,0,s/2,0);for(const dx of[-s*.37,s*.37])box(s*.09,s*1.03,s*1.03,palette.darkWood,g,dx,s/2,0);box(s*1.03,s*.09,s*1.03,palette.darkWood,g,0,s*.75,0);return autoRegister(g,'crate','补给箱');}
      function barrel(p,x,z){const g=new THREE.Group();g.position.set(x,0,z);p.add(g);cylinder(.34,.32,.85,12,palette.blue,g,0,.43,0);for(const y of[.2,.66])cylinder(.35,.35,.06,12,palette.navy,g,0,y,0);cylinder(.29,.29,.025,12,palette.lightWood,g,0,.87,0);return autoRegister(g,'barrel','燃油桶');}
      function fence(x,z,w){const g=new THREE.Group();g.position.set(x,0,z);island.add(g);for(const dx of[-w/2,0,w/2]){const post=box(.11,.72,.11,palette.darkWood,g,dx,.35,0);post.rotation.z=.035*Math.sin(dx+2);}for(const y of[.3,.59])box(w,.07,.07,palette.wood,g,0,y,0);return autoRegister(g,'fence','旧木栏');}
      const forestStart=island.children.length;
      ridge(-8.5,-18,5.3,4.1,4.8);ridge(-.8,-18.6,5.8,4.5,6.1);ridge(7,-17.7,4.8,4,4.3);ridge(13,-16.5,3.5,3.3,3.25);
      for(const [x,z,s]of[[-16,-15.2,1.05],[-13,-16,.9],[-10.5,-14.4,1.1],[-7.6,-14.1,1.03],[-4.1,-13.4,.9],[-2,-15.2,1.18],[1.2,-13.7,1.05],[4.3,-13.8,.9],[7.6,-14.1,1.16],[10.5,-13.2,.94],[13.5,-14.2,1.1],[15.1,-12.3,.9],[-17.5,-13.2,.8],[-11.5,-18.2,.95],[-4.3,-20.1,.75],[4.2,-20.6,.8],[10.8,-19.1,.9],[16.2,-15.4,.8]])pine(x,z,s);
      for(const [x,z,s]of[[-18,-12,.8],[-14,-13.4,1],[-9.5,-13.1,.85],[-5.5,-13.2,.75],[0,-12.9,.8],[5.8,-12.8,.8],[11.5,-12.5,.9],[16.3,-11.6,.8]])rock(x,z,s,s*.62,s*.9,palette.stoneLight);
      const forestGroup=captureGroup('forest','北侧山林','forest',forestStart,0,-17);
      // 泥土小径沿地势蜿蜒；没有十字网格和整齐外环。
      const pathCurves=[];
      function dirtPath(points,width){
        const c=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(p[0],.025,p[1])),false,'catmullrom',.35),positions=[],colors=[];pathCurves.push(c);
        for(let i=0;i<48;i++){const a=c.getPoint(i/48),b=c.getPoint((i+1)/48),ta=c.getTangent(i/48),tb=c.getTangent((i+1)/48),wa=width*(.48+.05*Math.sin(i*.8)),wb=width*(.48+.05*Math.sin((i+1)*.8));const sideA=new THREE.Vector3(-ta.z,0,ta.x).multiplyScalar(wa),sideB=new THREE.Vector3(-tb.z,0,tb.x).multiplyScalar(wb);
          for(const v of[a.clone().add(sideA),a.clone().sub(sideA),b.clone().add(sideB),b.clone().add(sideB),a.clone().sub(sideA),b.clone().sub(sideB)]){positions.push(v.x,v.y,v.z);const color=new THREE.Color('#b1a184');color.offsetHSL(0,0,(random()-.5)*.04);colors.push(color.r,color.g,color.b);}
        }
        const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));g.computeVertexNormals();const pivot=c.getPoint(.5);g.translate(-pivot.x,0,-pivot.z);const o=mesh(g,new THREE.MeshStandardMaterial({vertexColors:true,roughness:1,side:THREE.DoubleSide}),island,pivot.x,0,pivot.z);o.castShadow=false;return autoRegister(o,'path','泥土小径');
      }
      dirtPath([[0,.25],[-2.6,-.3],[-4.4,-1.8],[-5.6,-3],[-6.5,-3.6]],1.05);
      dirtPath([[0,.25],[2,.1],[3.6,-1.5],[5.5,-2.9]],.95);
      dirtPath([[0,.25],[-1.7,1.4],[-4.1,1.4],[-6.3,2.6],[-7.5,3.2]],1.1);
      dirtPath([[0,.25],[1.7,1.8],[3.6,2.8],[4.8,3.8]],.9);
      const zones=[
        {id:'lighthouse',name:'灯塔区',number:'01',x:-11,z:-6.8,w:14,d:12,profile:[[-6,-3.5],[-4.8,-5.3],[-1.7,-5.9],[1.4,-5.1],[4.9,-3.4],[5.9,-.7],[4.9,2.8],[2.1,4.5],[-1.1,4.7],[-4.8,2.9],[-6.4,.3]],labelOffset:[0,3.3]},
        {id:'home',name:'家区',number:'02',x:9,z:-6,w:13,d:10,profile:[[-5.5,-1.4],[-4.7,-4],[-1.7,-5.1],[2.6,-4.8],[5.8,-2.5],[6.4,.5],[4.4,3.4],[.9,4.1],[-2.3,3.7],[-5.3,1.9]],labelOffset:[0,3.2]},
        {id:'dock',name:'码头区',number:'03',x:-11,z:6.6,w:13,d:10,profile:[[-5.5,-2.6],[-2.7,-4.4],[1,-3.8],[4.8,-2],[6,1],[4.3,3.8],[1.4,4.4],[-2.3,3.7],[-5.6,2]],labelOffset:[-.3,2.8]},
        {id:'beach',name:'沙滩区',number:'04',x:10,z:7.6,w:16,d:13,profile:[[-6.4,-2.5],[-4.8,-5],[-1.3,-5.7],[2.1,-5.2],[5.7,-3.6],[8,-.7],[8.3,2.5],[6.7,5],[3,6.5],[-.5,6.3],[-3.4,4.7],[-5.8,2]],labelOffset:[.8,3.9]}
      ];
      for(const zone of zones){
        zone.contour=smoothContour(zone.profile,5);zone.group=new THREE.Group();zone.group.position.set(zone.x,0,zone.z);island.add(zone.group);register(zone.group,'zone-'+zone.id,zone.name,'region');
        zone.pickMaterial=new THREE.MeshBasicMaterial({transparent:true,opacity:0,depthWrite:false});polygonSurface(zone.contour,zone.pickMaterial,zone.group,.032);
        zone.edgeMaterial=new THREE.MeshBasicMaterial({color:'#e7c575',transparent:true,opacity:0,depthWrite:false,toneMapped:false});
        const outlineCurve=new THREE.CatmullRomCurve3(zone.contour.map(p=>new THREE.Vector3(p[0],.08,p[1])),true,'catmullrom',.2);zone.outline=mesh(new THREE.TubeGeometry(outlineCurve,zone.contour.length*2,.065,5,true),zone.edgeMaterial,zone.group);zone.outline.castShadow=false;
        zone.fillMaterial=new THREE.MeshBasicMaterial({color:'#ffdc7e',transparent:true,opacity:0,depthWrite:false});polygonSurface(zone.contour,zone.fillMaterial,zone.group,.045);
        zone.label=document.createElement('div');zone.label.className='zone-label';zone.label.dataset.zone=zone.id;zone.label.textContent=zone.name;$('zone-labels').appendChild(zone.label);zone.labelPoint=new THREE.Vector3(zone.labelOffset[0],.36,zone.labelOffset[1]);
      }
      // 灯塔立在西北岩岬上。小岛只保留维护所需的少量设施。
      let areaStart=island.children.length;
      const tower=new THREE.Group();tower.position.set(-12.4,0,-8.2);tower.scale.setScalar(3);island.add(tower);register(tower,'lighthouse-tower','灯塔');
      cylinder(1.75,2.0,.25,20,palette.stoneLight,tower,0,.16,0);cylinder(.78,1.2,4.8,20,palette.cream,tower,0,2.65,0);cylinder(.91,.95,.48,20,palette.red,tower,0,3.45,0);
      cylinder(1.04,1.11,.18,20,palette.navy,tower,0,5.05,0);cylinder(.71,.71,1.03,12,palette.navy,tower,0,5.65,0);
      const glass=new THREE.MeshStandardMaterial({color:'#ead6a2',roughness:.35,emissive:'#eebd64',emissiveIntensity:.55});const lanternGlass=cylinder(.66,.66,.71,12,glass.clone(),tower,0,5.65,0);
      const sweep=new THREE.Group();sweep.position.y=5.65;tower.add(sweep);
      const beamMaterial=new THREE.MeshBasicMaterial({color:'#ffe3a0',transparent:true,opacity:.07,depthWrite:false,side:THREE.DoubleSide,blending:THREE.AdditiveBlending,toneMapped:false});
      const beam=mesh(new THREE.ConeGeometry(1.2,10,24,1,true),beamMaterial,sweep,5,0,0);beam.rotation.z=Math.PI/2;beam.castShadow=false;beam.receiveShadow=false;sweep.visible=false;
      const beaconLight=new THREE.PointLight('#ffe3a0',0,65,1.4);beaconLight.position.set(0,5.65,0);tower.add(beaconLight);
      let gameMood=null;
      window.addEventListener('beacon:game-state',event=>{
        gameMood=event.detail;const night=gameMood.slot>=4,storm=gameMood.weather==='storm',foggy=gameMood.weather==='fog',powered=window.BeaconSimulation.hasPower(gameMood);
        const color={white:'#fff1c6',green:'#91cf92',amber:'#ffc36a',red:'#ed7560'}[gameMood.color];
        scene.background.set(night?'#233f53':storm?'#6b858b':foggy?'#a0b1ad':'#78a6a6');scene.fog.color.copy(scene.background);scene.fog.near=foggy?40:78;
        ambient.intensity=night?1.1:storm?1.5:2.1;sun.intensity=night?.45:storm?1.35:2.7;sun.color.set(night?'#9db7d1':'#fff1cf');
        waterUniforms.dark.value.set(night?'#183e52':storm?'#486773':'#4b7d87');waterUniforms.light.value.set(night?'#396678':'#6f9b9f');
        sweep.visible=night&&powered;beamMaterial.color.set(color);beaconLight.color.set(color);beaconLight.intensity=night&&powered?9:0;
        lanternGlass.material.emissive.set(color);lanternGlass.material.emissiveIntensity=night&&powered?2:.2;
        const fresh=window.BeaconSimulation.unseenContent(gameMood),regionContents={lighthouse:['lens','control','generator'],home:['board','tv'],beach:['safe','deep'],dock:['trade']};
        for(const zone of zones){
          const pending=(zone.id==='lighthouse'&&Object.keys(window.BeaconSimulation.CONFIG.facilities).some(id=>gameMood.facilityAlerts?.[id]&&window.BeaconSimulation.featureUnlocked(gameMood,id)))||regionContents[zone.id].some(id=>fresh.includes(id)),marker=zone.label.querySelector('[data-region-alert]');
          if(pending&&!marker)zone.label.insertAdjacentHTML('beforeend','<span class="condition-alert" data-region-alert="'+zone.id+'" data-alert="'+zone.id+'-zone" aria-label="有新解锁内容或设施状态提醒">!</span>');
          if(!pending)marker?.remove();
        }
        dockBoat.visible=!!window.BeaconSimulation.merchantFor(gameMood);
        areaWorld.updateState(gameMood);
      });
      for(let a=0;a<Math.PI*2;a+=Math.PI/3)cylinder(.035,.035,.98,6,palette.navy,tower,Math.cos(a)*.69,5.65,Math.sin(a)*.69);
      cylinder(0,.98,.65,20,palette.navy,tower,0,6.48,0);cylinder(.07,.07,.42,8,palette.gold,tower,0,6.97,0);box(.55,.94,.12,palette.navy,tower,.15,.63,1.08);box(.72,.12,.55,palette.stoneLight,tower,.15,.09,1.44);
      for(let i=0;i<4;i++){const step=box(.85,.04,.48,palette.stoneLight,island,-12.2+i*.22,.045,-6.4+i*.65);step.rotation.y=.1+i*.06;}
      let unitStart=island.children.length;box(2.1,1.55,1.7,palette.blue,island,-7.8,.8,-6.5);roof(2.5,2,.62,palette.navy,island,-7.8,1.58,-6.5);box(.65,1.02,.05,palette.darkWood,island,-7.8,.54,-5.62);captureGroup('maintenance-shed','检修棚','object',unitStart,-7.8,-6.5);
      barrel(island,-8.3,-4.6);crate(island,-7.3,-4.9,.7);const rail=fence(-14.9,-8.3,3);rail.rotation.y=.35;
      for(const [x,z,s]of[[-16,-9.4,1.1],[-15.5,-5.9,.75],[-8.9,-10.8,.7],[-17,-7.4,.7]])rock(x,z,s,s*.65,s*.85,palette.stoneLight);shrub(-9.3,-3.4,.45);shrub(-15.3,-4.5,.5);
      attachObjects(zones[0].group,island.children.slice(areaStart));
      // 林缘住屋：旧瓦、石基、门廊、一小片菜地和防风木栏。
      areaStart=island.children.length;unitStart=island.children.length;
      box(5.6,.25,4.3,palette.stoneLight,island,9.3,.15,-7.1);box(5.3,2.4,3.8,palette.wall,island,9.3,1.47,-7.1);roof(6.1,4.4,1.4,palette.roof,island,9.3,2.72,-7.1);
      box(.55,1.7,.55,palette.rock,island,10.8,3.45,-7.7);box(.73,.16,.73,palette.stoneLight,island,10.8,4.36,-7.7);box(.9,1.7,.07,palette.darkWood,island,9.3,1.01,-5.15);
      for(const x of[7.6,11]){box(.95,.85,.09,palette.lightWood,island,x,1.6,-5.15);box(.75,.65,.1,glass,island,x,1.6,-5.08);box(.055,.7,.03,palette.darkWood,island,x,1.6,-5.01);}
      box(5.55,.25,1.4,palette.wood,island,9.3,.18,-4.55);for(const x of[6.8,11.8])box(.11,1.95,.11,palette.darkWood,island,x,1.15,-4.02);roof(5.8,1.65,.35,palette.roof,island,9.3,2.15,-4.55);box(1.6,.12,.45,palette.stoneLight,island,9.3,.08,-3.62);
      captureGroup('home-house','守塔人住屋','object',unitStart,9.3,-7.1);
      unitStart=island.children.length;box(1.4,.24,2.2,palette.darkWood,island,13.25,.16,-6);box(1.2,.04,2,palette.wood,island,13.25,.3,-6);for(let j=0;j<4;j++)shrub(13.25,-6.7+j*.45,.23);captureGroup('home-garden','小菜圃','object',unitStart,13.25,-6);
      const gardenFence=fence(12.7,-8.5,3.6);gardenFence.rotation.y=-.12;crate(island,6.4,-6.8,.75);shrub(14,-9,.7);pine(14.4,-10.1,.7);shrub(5.6,-8.1,.65);
      attachObjects(zones[1].group,island.children.slice(areaStart));
      // 背风的小水湾里只有一座旧栈桥和一条系泊艇。
      areaStart=island.children.length;unitStart=island.children.length;
      for(const x of[-14.2,-12.2])box(.13,1.8,.13,palette.darkWood,island,x,.9,5.5);roof(2.8,2.2,.5,palette.navy,island,-13.2,1.9,5.1);box(2.3,.12,1.7,palette.wood,island,-13.2,.12,5.1);captureGroup('dock-shed','码头遮雨棚','object',unitStart,-13.2,5.1);
      crate(island,-9.6,5.2,.95);crate(island,-8.55,5.45,.65);barrel(island,-8.2,7.7);const rope=mesh(new THREE.TorusGeometry(.38,.075,8,18),palette.lightWood,island,-9,.13,8);rope.rotation.x=Math.PI/2;
      unitStart=island.children.length;box(2.45,.2,8.4,palette.darkWood,island,-11.8,-.12,13.6);
      for(let i=0;i<21;i++){const plank=box(2.4,.09,.34,palette.lightWood,island,-11.8,.025+Math.sin(i)*.012,9.55+i*.4);plank.rotation.y=Math.sin(i*2)*.01;}
      for(const x of[-12.83,-10.77])for(const z of[10,13.5,17.4]){cylinder(.12,.14,2,8,palette.darkWood,island,x,-.5,z);cylinder(.16,.16,.09,8,palette.lightWood,island,x,.55,z);}
      captureGroup('dock-pier','旧木栈桥','object',unitStart,-11.8,13.6);
      function makeBoat(x,z,angle){const group=new THREE.Group();group.position.set(x,-.77,z);group.rotation.y=angle;island.add(group);const shape=new THREE.Shape();shape.moveTo(0,-1.8);shape.quadraticCurveTo(.95,-.8,.7,1.3);shape.quadraticCurveTo(0,1.85,-.7,1.3);shape.quadraticCurveTo(-.95,-.8,0,-1.8);const hull=mesh(new THREE.ExtrudeGeometry(shape,{depth:.45,bevelEnabled:true,bevelThickness:.06,bevelSize:.04,bevelSegments:1,steps:1}),palette.navy,group);hull.rotation.x=-Math.PI/2;const deck=mesh(new THREE.ShapeGeometry(shape),palette.lightWood,group,0,.51,0);deck.rotation.x=-Math.PI/2;deck.scale.set(.77,.83,1);deck.castShadow=false;for(const zz of[-.6,.55])box(1.3,.1,.3,palette.cream,group,0,.61,zz);const oar=box(.1,.08,2.7,palette.wood,group,.4,.71,0);oar.rotation.y=.25;return autoRegister(group,'boat','系泊艇');}
      const dockBoat=makeBoat(-14.1,14.8,.13);shrub(-15.4,5.5,.55);rock(-16,8.9,.9,.55,.7);attachObjects(zones[2].group,island.children.slice(areaStart));
      // 海湾沙滩与岸线连成一片，漂流物零散分布在涨潮线附近。
      areaStart=island.children.length;unitStart=island.children.length;
      const pool=smoothContour([[13.1,6.3],[14.4,5.8],[16.4,6.5],[16.1,7.4],[14.1,7.8],[12.9,7.1]],4);polygonSurface(pool,mat('#7eaaa4'),island,.035);captureGroup('tide-pool','礁石潮池','object',unitStart,14.7,6.8);
      for(const [x,z,s]of[[12.9,6.1,.48],[14,5.6,.42],[16.7,6.5,.65],[16,7.9,.45],[18,10.3,.6],[7.2,4.4,.35]])rock(x,z,s,s*.54,s*.9,palette.stoneLight);
      unitStart=island.children.length;const log=cylinder(.17,.23,3.5,9,palette.wood,island,8,.25,8.4);log.rotation.z=Math.PI/2;log.rotation.y=.45;const branch=cylinder(.065,.1,1.05,7,palette.darkWood,island,8.55,.33,8.7);branch.rotation.z=1.1;branch.rotation.y=-.5;captureGroup('beach-driftwood','海漂枯木','object',unitStart,8,8.4);
      for(let i=0;i<3;i++){const plank=box(1.4+random()*.5,.08,.24,palette.lightWood,island,6.4+i*.32,.08,10.9+i*.25);plank.rotation.y=.4+i*.17;}
      for(const [x,z]of[[11.5,11.9],[15.5,9],[6.4,5.5],[12.4,4.5],[16.5,11.2]]){const shell=ball(.13,palette.cream,island,x,.06,z);shell.scale.set(1.3,.45,1);}
      const starShape=new THREE.Shape();for(let i=0;i<10;i++){const a=i*Math.PI/5,r=i%2?.12:.29;const x=Math.sin(a)*r,y=Math.cos(a)*r;i?starShape.lineTo(x,y):starShape.moveTo(x,y);}starShape.closePath();const star=mesh(new THREE.ShapeGeometry(starShape),palette.red,island,11,.045,10);star.rotation.x=-Math.PI/2;star.castShadow=false;
      for(const [x,z]of[[4.7,5.5],[5.2,7.5],[7.1,12.3],[16.8,4.7]])shrub(x,z,.3);
      attachObjects(zones[3].group,island.children.slice(areaStart));
      // 岸外礁石与少量高草强化海岛的尺度和风化感。
      for(const [x,z,s]of[[-22,-8,1.4],[-23.7,-5.6,.9],[-21.5,1.4,.8],[-18.9,12.5,.55],[22,3.8,.9],[20.4,12.8,.7]]){const o=rock(x,z,s,s*.65,s*.8,palette.rock);o.position.y=-.77;}
      for(const [x,z,s]of[[-17,-2,.45],[-3.3,-10.2,.5],[2.2,-8.9,.45],[15.9,-1,.65],[-17.5,3,.45],[-4.1,7.5,.4]])shrub(x,z,s);
      const bladeGeometry=new THREE.BufferGeometry();bladeGeometry.setAttribute('position',new THREE.Float32BufferAttribute([-.11,0,0,.07,.52,0,.13,0,0,0,0,-.1,0,.4,.06,0,0,.12],3));bladeGeometry.computeVertexNormals();
      const grassMesh=new THREE.InstancedMesh(bladeGeometry,new THREE.MeshStandardMaterial({color:'#6f8255',side:THREE.DoubleSide,roughness:1}),420),dummy=new THREE.Object3D();let grassCount=0;
      for(let attempt=0;attempt<2500&&grassCount<420;attempt++){const x=-19+random()*39,z=-20+random()*35;if(!polygonInfo(x,z,coast).inside||polygonInfo(x,z,sandCoast).inside)continue;let pathDistance=Infinity;for(const c of pathCurves)for(let j=0;j<=12;j++){const p=c.getPoint(j/12);pathDistance=Math.min(pathDistance,Math.hypot(x-p.x,z-p.z));}if(pathDistance<.9)continue;dummy.position.set(x,.015,z);dummy.rotation.y=random()*Math.PI;dummy.scale.setScalar(.4+random()*.65);dummy.updateMatrix();grassMesh.setMatrixAt(grassCount++,dummy.matrix);}
      grassMesh.count=grassCount;grassMesh.instanceMatrix.needsUpdate=true;grassMesh.receiveShadow=true;island.add(grassMesh);register(grassMesh,'coastal-grass','海岸野草');
      // 新增内容放在原有物件之后，保持旧布局中树木、岩石和其他区域的对象ID稳定。
      const northernExtension=smoothContour([[-9,-19],[-8,-25],[-3,-31],[4,-35],[12,-35.5],[19,-32],[24,-27],[24.5,-20],[21.5,-15],[18,-13],[15,-16],[8,-18],[1,-18.6],[-4,-17.8]],5);
      const extensionStart=island.children.length;
      const extensionLand=polygonSurface(northernExtension,landMaterial,island,-.026),extensionColors=[];
      for(let i=0;i<extensionLand.geometry.attributes.position.count;i++){const x=extensionLand.geometry.attributes.position.getX(i),z=-extensionLand.geometry.attributes.position.getY(i),n=Math.sin(x*.39+z*.23)*.03+Math.cos(z*.47)*.018,c=new THREE.Color('#879570');c.offsetHSL(n*.25,n*.2,n);extensionColors.push(c.r,c.g,c.b);}
      extensionLand.geometry.setAttribute('color',new THREE.Float32BufferAttribute(extensionColors,3));
      coastRibbon(1,1.025,-.026,-.52,false,northernExtension);coastRibbon(1.025,1.06,-.52,-1.2,false,northernExtension);coastRibbon(1.06,1.19,-1.105,-1.105,true,northernExtension);
      ridge(1,-27,5.7,4.5,6.3);ridge(9,-29,6.1,5.1,8.2);ridge(17.4,-25,5.1,4.5,6.2);ridge(18.3,-18.5,3.7,3.2,4.6);
      for(const [x,z,s]of[[-5.2,-22.6,.9],[-3.5,-25,1.12],[-.8,-24,1.05],[2.5,-23.7,1.2],[5.1,-25,1.08],[8,-23.7,1.15],[11.4,-24,1.2],[14.4,-22.1,1.05],[17.2,-21,1.12],[20.7,-19.2,.95],[-1.8,-28.2,1.1],[1.4,-30.3,1.12],[4.4,-31.7,.92],[7.4,-32.5,1.05],[11.8,-32.4,1.12],[15.3,-30.2,1.15],[18.5,-28.6,1.05],[21.5,-25.7,1.03],[21.9,-23.1,1.08],[-5.1,-26.8,.86],[2,-33,.84],[12,-34,.82],[18.2,-19.3,1.2],[14.6,-19.6,1.05],[5.6,-20.9,.95]])pine(x,z,s);
      for(const [x,z,s]of[[-7,-22.4,.9],[-4.6,-28.5,1.15],[3.2,-25.1,.9],[13.2,-26,1.1],[21.5,-21.7,.85],[18.7,-16.9,.8]])rock(x,z,s,s*.6,s*.85,palette.stoneLight);
      for(const [x,z,s]of[[-4,-23,.55],[4,-24.8,.6],[13.3,-22.9,.7],[20.4,-24.4,.6],[16.7,-28.6,.55]])shrub(x,z,s);
      for(let i=3;i<northernExtension.length;i+=14){const points=[];for(let j=0;j<7;j++){const p=northernExtension[(i+j)%northernExtension.length];points.push([p[0]*1.06,-1.08,p[1]*1.06]);}if(points.every(p=>p[2]<-23||p[0]>21))foamLine(points);}
      attachObjects(forestGroup,island.children.slice(extensionStart));

      let facilityWorking=false;
      const player = new THREE.Group();island.add(player);
      const body = new THREE.Group();player.add(body);
      const leftLeg = new THREE.Group();leftLeg.position.set(-.245,.8,0);body.add(leftLeg);
      const rightLeg = new THREE.Group();rightLeg.position.set(.245,.8,0);body.add(rightLeg);
      for(const leg of [leftLeg,rightLeg]) {
        cylinder(.145,.125,.62,12,palette.trousers,leg,0,-.26,0);
        box(.28,.27,.43,palette.boots,leg,0,-.65,.08);
        ball(.14,palette.boots,leg,0,-.65,.22).scale.set(1,.9,.8);
        box(.29,.06,.46,palette.black,leg,0,-.77,.09);
      }
      cylinder(.405,.54,.91,16,palette.yellow,body,0,1.16,0);
      cylinder(.47,.485,.085,16,palette.white,body,0,1.08,0);
      box(.026,.62,.038,palette.gold,body,0,1.24,.442);
      const collar=mesh(new THREE.TorusGeometry(.27,.095,8,20),palette.gold,body,0,1.63,0);
      collar.rotation.x=Math.PI/2;
      const leftArm=new THREE.Group();leftArm.position.set(-.46,1.5,0);body.add(leftArm);
      const rightArm=new THREE.Group();rightArm.position.set(.46,1.5,0);body.add(rightArm);
      for(const [arm,side] of [[leftArm,-1],[rightArm,1]]) {
        arm.rotation.z=side*.11;
        cylinder(.15,.125,.58,12,palette.yellow,arm,0,-.27,0);
        cylinder(.127,.127,.075,12,palette.gold,arm,0,-.555,0);
        ball(.135,palette.skin,arm,0,-.64,.01);
      }
      ball(.32,palette.skin,body,0,1.92,.015).scale.set(.96,1.06,.96);
      for(const side of [-1,1]) {
        ball(.075,palette.skin,body,side*.3,1.9,.015);
        ball(.031,palette.black,body,side*.105,1.94,.305);
      }
      ball(.057,palette.skin,body,0,1.84,.328);
      const cap=ball(.335,palette.navy,body,0,2.105,0);cap.scale.y=.44;
      cylinder(.33,.33,.06,20,palette.navy,body,0,2.075,0);
      box(.49,.045,.32,palette.navy,body,0,2.08,.24);
      box(.48,.58,.22,palette.trousers,body,0,1.2,-.43);
      box(.17,.17,.045,palette.gold,body,0,1.22,-.56);
      const blob=mesh(new THREE.CircleGeometry(.52,32),new THREE.MeshBasicMaterial({color:'#52685a',transparent:true,opacity:.13,depthWrite:false}),island,0,.035,0);
      blob.rotation.x=-Math.PI/2;blob.castShadow=false;
      let areaWorld=null;
      let currentArea=null,nearFacility=null,mapReturn=null;

      const bounds={minX:Math.min(...walkOutline.map(p=>p[0])),maxX:Math.max(...walkOutline.map(p=>p[0])),minZ:Math.min(...walkOutline.map(p=>p[1])),maxZ:Math.max(...walkOutline.map(p=>p[1]))};
      const playerRadius=.42,zoneReach=1.6;
      const held=new Set();
      const moveCodes=new Set(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowLeft','ArrowDown','ArrowRight']);
      const keyAliases={ArrowUp:'KeyW',ArrowLeft:'KeyA',ArrowDown:'KeyS',ArrowRight:'KeyD'};
      let speedScale=1.6,zoomDistance=1,follow=true,stride=0,walkBlend=0,heading=.1,elapsed=0,lastTime=0,toastUntil=0;
      let nearZone=null,lastEnteredZone=null,entryCount=0,running=false,frames=0,hovered=null,mousePosition=null,mouseLabel=null,autoWalk=null;
      const sceneRaycaster=new THREE.Raycaster(),scenePointer=new THREE.Vector2(),scenePlane=new THREE.Plane(new THREE.Vector3(0,1,0),0),sceneGround=new THREE.Vector3();
      const projected=new THREE.Vector3(),wantedCamera=new THREE.Vector3();
      function refreshKeys(){for(const el of document.querySelectorAll('[data-key]'))el.classList.toggle('active',[...held].some(code=>(keyAliases[code]||code)===el.dataset.key));}
      function setRunning(value){if(value===running)return;running=value;$('run-indicator').textContent=value?'奔跑 ×1.5':'步行';$('run-indicator').classList.toggle('active',value);}
      function clearKeys(){held.clear();autoWalk=null;refreshKeys();setRunning(false);}
      function reset(){
        clearKeys();player.position.set(currentArea?currentArea.spawn.x:0,0,currentArea?currentArea.spawn.z:.25);heading=.1;player.rotation.y=heading;walkBlend=0;stride=0;
        updateCamera(1);updateZones();showToast(currentArea?'已回到区域入口':'已回到岛中央');
      }
      let areaTransition=null;
      function cancelAreaTransition(){if(!areaTransition)return;cancelAnimationFrame(areaTransition.frame);areaTransition.overlay.remove();areaTransition=null;document.body.classList.remove('area-transition');}
      function revealArea(direction){
        cancelAreaTransition();clearKeys();renderer.render(currentArea?currentArea.scene:scene,camera);
        const rect=canvas.getBoundingClientRect(),overlay=document.createElement('canvas');overlay.className='area-transition-snapshot';overlay.dataset.direction=direction;overlay.width=canvas.width;overlay.height=canvas.height;overlay.getContext('2d').drawImage(canvas,0,0);overlay.style.cssText='left:'+rect.left+'px;top:'+rect.top+'px;width:'+rect.width+'px;height:'+rect.height+'px';document.body.appendChild(overlay);document.body.classList.add('area-transition');
        const transition={direction,progress:0,overlay,frame:0},radius=Math.hypot(rect.width/2,rect.height/2)+2,duration=matchMedia('(prefers-reduced-motion: reduce)').matches?80:600;areaTransition=transition;
        function mask(t){const r=direction==='enter'?radius*t:radius*(1-t),inside=direction==='enter'?'transparent':'#000',outside=direction==='enter'?'#000':'transparent',value='radial-gradient(circle at 50% 50%,'+inside+' '+r+'px,'+outside+' '+(r+1)+'px)';overlay.style.maskImage=value;overlay.style.webkitMaskImage=value;overlay.dataset.progress=String(t);}
        mask(0);let start=null;function tick(now){if(areaTransition!==transition)return;if(start===null)start=now;const t=Math.min(1,(now-start)/duration);transition.progress=t;mask(t*t*(3-2*t));if(t>=1)cancelAreaTransition();else transition.frame=requestAnimationFrame(tick);}transition.frame=requestAnimationFrame(tick);
      }
      function activateArea(id,wake=false){
        if(!wake&&window.beaconGameUI?.allowTutorial&&!window.beaconGameUI.allowTutorial('area',id))return;
        if(areaTransition&&!wake)return;areaWorld.sync();const next=areaWorld.list.get(id);if(!next||next===currentArea&&!wake)return;if(wake)cancelAreaTransition();else revealArea('enter');
        if(!currentArea)mapReturn={position:player.position.clone(),zoom:zoomDistance};
        if(wake){const home=zones.find(z=>z.id==='home'),p=new THREE.Vector3(0,0,6.2);home.group.localToWorld(p);island.worldToLocal(p);mapReturn={position:p,zoom:mapReturn?.zoom||1};}
        clearKeys();hovered=null;mousePosition=null;mouseLabel=null;currentArea=next;nearZone=null;nearFacility=null;next.scene.add(player,blob);
        const spawn=wake?next.wake:next.spawn;player.position.set(spawn.x,0,spawn.z);zoomDistance=1;$('zoom').value=100;$('zoom-value').value='100%';
        for(const z of zones){z.label.style.display='none';z.edgeMaterial.opacity=0;z.fillMaterial.opacity=0;}
        $('scene-title').textContent=next.name;$('merchant-hours').hidden=next.id!=='dock';$('return-island').hidden=false;document.body.classList.add('in-area');
        resolveCollisions();resize();updateCamera(1);updateZones();
        window.dispatchEvent(new CustomEvent('beacon:area-changed',{detail:{id:next.id,name:next.name}}));
      }
      function leaveArea(){
        if(!currentArea||areaTransition)return;if(window.beaconGameUI?.allowTutorial&&!window.beaconGameUI.allowTutorial('area',null))return;revealArea('exit');clearKeys();island.add(player,blob);player.position.copy(mapReturn?.position||new THREE.Vector3(0,0,.25));zoomDistance=mapReturn?.zoom||1;
        currentArea=null;hovered=null;mousePosition=null;mouseLabel=null;nearFacility=null;nearZone=null;areaWorld.hide();$('merchant-hours').hidden=true;$('scene-title').textContent='守塔人 · 外海孤岛';$('return-island').hidden=true;document.body.classList.remove('in-area');
        $('zoom').value=Math.round(zoomDistance*100);$('zoom-value').value=Math.round(zoomDistance*100)+'%';resolveCollisions();resize();updateCamera(1);updateZones();
        window.dispatchEvent(new CustomEvent('beacon:area-changed',{detail:{id:null,name:'外海孤岛'}}));
      }
      window.addEventListener('beacon:tutorial-hint',event=>showToast(event.detail.text));
      function showToast(text){$('toast').textContent=text;$('toast').classList.add('show');toastUntil=performance.now()+2100;}
      function updateCamera(alpha){
        const yaw=layoutCamera.yaw*Math.PI/180,pitch=layoutCamera.pitch*Math.PI/180,radius=Math.hypot(23,39,27);
        cameraOffset.set(Math.sin(yaw)*Math.cos(pitch)*radius,Math.sin(pitch)*radius,Math.cos(yaw)*Math.cos(pitch)*radius);
        wantedCamera.set((currentArea?currentArea.focus.x:layoutCamera.targetX)+(!editor.open&&follow?THREE.MathUtils.clamp(player.position.x*(currentArea ? .2 : .55),currentArea?-2:-7,currentArea?2:7):0),currentArea?currentArea.focus.y:.45,(currentArea?currentArea.focus.z:layoutCamera.targetZ)+(!editor.open&&follow?THREE.MathUtils.clamp(player.position.z*(currentArea ? .2 : .55),currentArea?-2:-5,currentArea?2:5):0));
        cameraTarget.lerp(wantedCamera,alpha);
        camera.position.copy(cameraTarget).add(cameraOffset);
        camera.lookAt(cameraTarget);camera.updateMatrixWorld();
      }
      function resize(){
        const rect=canvas.getBoundingClientRect(),w=Math.max(1,rect.width),h=Math.max(1,rect.height),aspect=w/h;
        viewport={left:rect.left,top:rect.top,width:w,height:h};
        const baseView=currentArea?currentArea.viewHeight:layoutCamera.viewHeight;
        const viewHeight=Math.max(baseView,baseView*34/24/aspect)*zoomDistance;
        camera.left=-viewHeight*aspect/2;camera.right=viewHeight*aspect/2;
        camera.top=viewHeight/2;camera.bottom=-viewHeight/2;camera.updateProjectionMatrix();
        renderer.setSize(w,h,false);
      }
      function setZoom(value){zoomDistance=THREE.MathUtils.clamp(value,.75,1.4);$('zoom').value=Math.round(zoomDistance*100);$('zoom-value').value=Math.round(zoomDistance*100)+'%';resize();}
      function zoneMetrics(zone){
        const angle=zone.group.rotation.y,c=Math.cos(angle),s=Math.sin(angle),sx=zone.group.scale.x,sz=zone.group.scale.z;
        zone.x=zone.group.position.x;zone.z=zone.group.position.z;
        const key=[zone.x,zone.z,angle,sx,sz].join(',');
        if(zone.contourKey!==key){zone.contourKey=key;zone.worldContour=zone.contour.map(([x,z])=>[zone.x+c*x*sx+s*z*sz,zone.z-s*x*sx+c*z*sz]);zone.minX=Math.min(...zone.worldContour.map(p=>p[0]));zone.maxX=Math.max(...zone.worldContour.map(p=>p[0]));zone.minZ=Math.min(...zone.worldContour.map(p=>p[1]));zone.maxZ=Math.max(...zone.worldContour.map(p=>p[1]));}
        return zone.worldContour;
      }
      function zoneDistance(zone){
        if(!zone.group.visible)return Infinity;const info=polygonInfo(player.position.x,player.position.z,zoneMetrics(zone));return info.inside?0:info.distance;
      }
      function sceneInputAllowed(){return !editor.open&&!areaTransition&&!facilityWorking&&!window.beaconGameUI?.isOpen();}
      function pickSceneTarget(){
        if(!sceneInputAllowed())return null;
        const candidates=currentArea?currentArea.targets.filter(t=>t.enabled&&t.group.visible):zones.filter(z=>z.group.visible);
        if(mouseLabel)return candidates.find(t=>t.id===mouseLabel)||null;if(!mousePosition)return null;
        scenePointer.set((mousePosition.x-viewport.left)/viewport.width*2-1,-(mousePosition.y-viewport.top)/viewport.height*2+1);sceneRaycaster.setFromCamera(scenePointer,camera);
        const roots=candidates.flatMap(t=>t.follow?[t.group,t.follow]:[t.group]);
        for(const hit of sceneRaycaster.intersectObjects(roots,true)){
          let node=hit.object,hidden=false;while(node){if(!node.visible||node.material?.transparent&&node.material.opacity===0)hidden=true;node=node.parent;}if(hidden)continue;
          for(const target of candidates){for(let node=hit.object;node;node=node.parent)if(node===target.group||node===target.follow)return target;}
        }
        if(!sceneRaycaster.ray.intersectPlane(scenePlane,sceneGround))return null;
        if(!currentArea)return candidates.find(z=>polygonInfo(sceneGround.x,sceneGround.z,zoneMetrics(z)).inside)||null;
        return candidates.find(t=>t.radius?Math.hypot(sceneGround.x-t.x,sceneGround.z-t.z)<=t.radius+.18:Math.abs(sceneGround.x-t.x)<=t.w/2+.18&&Math.abs(sceneGround.z-t.z)<=t.d/2+.18)||null;
      }
      function interactSceneTarget(target){
        if(!target||!sceneInputAllowed())return;clearKeys();
        if(currentArea){if(!window.beaconGameUI.allowTutorial('target',target.id,{area:currentArea.id}))return;}
        else if(!window.beaconGameUI.allowTutorial('area',target.id))return;
        const reach=currentArea?1.65:zoneReach;
        if(targetDistance(target,player.position)<=reach&&nearestTarget(player.position)===target){executeSceneTarget(target);return;}
        const points=currentArea?[...(currentArea.walkOutline||[[-currentArea.bounds.rx,-currentArea.bounds.rz],[currentArea.bounds.rx,currentArea.bounds.rz]]),...(currentArea.extraWalk||[]).flatMap(([x0,x1,z0,z1])=>[[x0,z0],[x1,z1]])]:walkOutline;
        const limits={minX:Math.min(...points.map(p=>p[0]))-1,maxX:Math.max(...points.map(p=>p[0]))+1,minZ:Math.min(...points.map(p=>p[1]))-1,maxZ:Math.max(...points.map(p=>p[1]))+1};
        const path=window.BeaconNavigation.findPath({start:{x:player.position.x,z:player.position.z},bounds:limits,reach:reach-.2,distanceToTarget:p=>targetDistance(target,p),isGoal:p=>targetDistance(target,p)<=reach-.2&&nearestTarget(p)===target,isWalkable:p=>{const q=new THREE.Vector3(p.x,0,p.z);constrainPosition(q);return Math.hypot(q.x-p.x,q.z-p.z)<.001;}});
        if(!path){showToast('暂时无法走到这里，请换个方向靠近。');return;}
        autoWalk={target,path,area:currentArea?.id||null,reach,stuck:0};
      }
      function targetDistance(target,p){
        if(!currentArea){const q=polygonInfo(p.x,p.z,zoneMetrics(target));return q.inside?0:q.distance;}
        return target.radius?Math.max(0,Math.hypot(p.x-target.x,p.z-target.z)-target.radius):Math.hypot(Math.max(0,Math.abs(p.x-target.x)-target.w/2),Math.max(0,Math.abs(p.z-target.z)-target.d/2));
      }
      function nearestTarget(p){
        let near=null,best=currentArea?1.7:zoneReach;for(const t of currentArea?currentArea.targets:zones){if(t.enabled===false||!t.group.visible)continue;const d=targetDistance(t,p);if(d<best){near=t;best=d;}}return near;
      }
      function executeSceneTarget(target){
        if(!sceneInputAllowed())return;autoWalk=null;
        if(currentArea){if(target.id==='exit')leaveArea();else window.dispatchEvent(new CustomEvent('beacon:interact',{detail:{area:currentArea.id,id:target.id}}));}
        else{lastEnteredZone=target.id;entryCount++;window.dispatchEvent(new CustomEvent('beacon:enter-zone',{detail:{id:target.id,name:target.name}}));}
      }
      function updateZones(){
        hovered=pickSceneTarget();canvas.style.cursor=hovered?'pointer':'';
        $('zone-prompt').querySelector('kbd').textContent=hovered?'左键':'空格';
        if(currentArea){nearFacility=areaWorld.update(currentArea,player,camera,viewport,elapsed,hovered);const target=hovered||nearFacility;$('zone-prompt').querySelector('small').textContent=target?.locked?'查看解锁要求':'交互，回车或空格确认菜单';$('zone-prompt').classList.toggle('visible',!!target);$('zone-prompt-name').textContent=target?(target.id==='exit'?'返回小岛':target.locked?target.name:'交互：'+target.name):'';if(target?.locked)$('zone-prompt-name').insertAdjacentHTML('beforeend',window.BeaconIcons.svg('lock','facility-lock-icon'));return;}
        $('zone-prompt').querySelector('small').textContent='进入该区域';
        let nearest=null,best=zoneReach;
        for(const zone of zones){zoneMetrics(zone);const distance=editor.open?Infinity:zoneDistance(zone);if(distance<best){best=distance;nearest=zone;}}
        if(nearZone&&nearZone!==nearest&&zoneDistance(nearZone)<zoneReach&&zoneDistance(nearZone)<best+.08)nearest=nearZone;
        if(nearest!==nearZone){
          nearZone=nearest;
        }
        const promptTarget=hovered||nearZone;$('zone-prompt').classList.toggle('visible',!!promptTarget);$('zone-prompt-name').textContent=promptTarget?'进入'+promptTarget.name:'';
        for(const zone of zones){
          const active=zone===promptTarget||(editor.open&&editor.selected===zone.group);zone.label.classList.toggle('active',active);
          zone.edgeMaterial.color.set('#edc675');
          zone.edgeMaterial.opacity=active?.94+Math.sin(elapsed*4)*.05:0;
          zone.fillMaterial.opacity=active?.045:0;
          projected.copy(zone.labelPoint);zone.group.localToWorld(projected);projected.project(camera);
          zone.label.style.display=zone.group.visible?'':'none';
          let labelX=viewport.left+(projected.x+1)*viewport.width/2,labelY=viewport.top+(1-projected.y)*viewport.height/2;
          {
            const halfW=zone.label.offsetWidth/2,halfH=zone.label.offsetHeight/2,status=document.querySelector('.game-hud')?.getBoundingClientRect();
            labelX=THREE.MathUtils.clamp(labelX,viewport.left+halfW+8,viewport.left+viewport.width-halfW-8);labelY=THREE.MathUtils.clamp(labelY,viewport.top+halfH+8,viewport.top+viewport.height-halfH-8);
            if(status&&labelX+halfW>status.left&&labelX-halfW<status.right&&labelY+halfH>status.top&&labelY-halfH<status.bottom){
              if(status.right+halfW*2+18<viewport.left+viewport.width)labelX=status.right+halfW+10;
              else{labelX=viewport.left+viewport.width-halfW-12;labelY=Math.min(viewport.top+viewport.height-halfH-8,status.bottom+halfH+10);}
            }
          }
          zone.label.style.left=labelX+'px';zone.label.style.top=labelY+'px';
        }
      }
      function enterZone(){
        if(currentArea){if(!nearFacility)return;if(nearFacility.id==='exit'){leaveArea();return;}window.dispatchEvent(new CustomEvent('beacon:interact',{detail:{area:currentArea.id,id:nearFacility.id}}));return;}
        if(!nearZone)return;
        lastEnteredZone=nearZone.id;entryCount++;
        window.dispatchEvent(new CustomEvent('beacon:enter-zone',{detail:{id:nearZone.id,name:nearZone.name}}));
      }
      // 海岸、北侧山林与四区均按实际轮廓计算，编辑变换后不再保留隐形矩形边界。
      function constrainPosition(position){
        if(currentArea){areaWorld.resolve(currentArea,position,playerRadius);position.y=areaWorld.groundHeight(currentArea,position);return;}
        for(let pass=0;pass<4;pass++){
          for(const zone of zones){
            if(!zone.group.visible)continue;const info=polygonInfo(position.x,position.z,zoneMetrics(zone));
            if(info.inside){position.x=info.x-info.nx*(playerRadius+.005);position.z=info.z-info.nz*(playerRadius+.005);}
            else if(info.distance<playerRadius){const d=Math.max(info.distance,1e-6);position.x=info.x+(position.x-info.x)/d*playerRadius;position.z=info.z+(position.z-info.z)/d*playerRadius;}
          }
          for(const outline of[walkOutline,coast]){const info=polygonInfo(position.x,position.z,outline);if(!info.inside||info.distance<playerRadius){position.x=info.x+info.nx*(playerRadius+.005);position.z=info.z+info.nz*(playerRadius+.005);}}
        }
      }
      function resolveCollisions(){constrainPosition(player.position);}
      $('speed').addEventListener('input',event=>{speedScale=Number(event.target.value)/100;$('speed-value').value=event.target.value+'%';});
      $('zoom').addEventListener('input',event=>setZoom(Number(event.target.value)/100));
      $('follow').addEventListener('change',event=>{follow=event.target.checked;});
      $('return-island').addEventListener('click',()=>{if(currentArea)interactSceneTarget(currentArea.targets.find(t=>t.id==='exit'));canvas.focus({preventScroll:true});});
      window.addEventListener('beacon:return-island',leaveArea);window.addEventListener('beacon:reset-world',reset);
      window.addEventListener('beacon:enter-zone',event=>activateArea(event.detail.id));
      window.addEventListener('keydown',event=>{
        if(areaTransition){event.preventDefault();return;}
        if(event.code==='F2'){event.preventDefault();if(!event.repeat){window.beaconGameUI?.close();setEditorMode(!editor.open);}return;}
        if(editor.open)return;
        if(window.beaconGameUI?.isOpen())return;
        if(event.code==='Escape'&&currentArea){event.preventDefault();leaveArea();return;}
        if(event.target.matches('summary'))return;
        if(event.ctrlKey||event.metaKey||event.altKey)return;
        // 方向键保留滑块的原生操作；WASD可以直接从面板回到场景。
        if(event.target.matches('textarea,select,input[type="text"]'))return;
        if(event.target.matches('input[type="range"]')&&event.code.startsWith('Arrow'))return;
        if(moveCodes.has(event.code)){event.preventDefault();autoWalk=null;canvas.focus({preventScroll:true});held.add(event.code);refreshKeys();}
        if(event.code==='ShiftLeft'||event.code==='ShiftRight')held.add(event.code);
        if(event.code==='Space'&&!event.target.matches('button,input')){event.preventDefault();if(!event.repeat)enterZone();}
      });
      window.addEventListener('keyup',event=>{held.delete(event.code);if(moveCodes.has(event.code))refreshKeys();if(event.code.startsWith('Shift')&&!held.has('ShiftLeft')&&!held.has('ShiftRight'))setRunning(false);});
      window.addEventListener('blur',clearKeys);
      window.addEventListener('beacon:ui-block',clearKeys);
      window.addEventListener('beacon:facility-work-start',()=>{clearKeys();facilityWorking=true;});
      window.addEventListener('beacon:facility-work-end',()=>{facilityWorking=false;});
      window.addEventListener('beacon:wake',()=>{
        activateArea('home',true);
      });
      document.addEventListener('visibilitychange',()=>{clearKeys();lastTime=0;});
      for(const input of document.querySelectorAll('input,button,summary'))input.addEventListener('focus',clearKeys);
      canvas.addEventListener('pointerdown',()=>canvas.focus({preventScroll:true}));
      document.addEventListener('pointermove',event=>{
        const label=event.target.closest('.zone-label,.area-label');mouseLabel=label&&!label.hidden?(label.dataset.facility||label.dataset.zone):null;mousePosition=event.target===canvas?{x:event.clientX,y:event.clientY}:null;
      });
      document.addEventListener('pointerleave',()=>{mousePosition=null;mouseLabel=null;hovered=null;});
      document.addEventListener('click',event=>{if(event.button!==0)return;const label=event.target.closest('.zone-label,.area-label');if(event.target!==canvas&&!label)return;if(event.target===canvas){mousePosition={x:event.clientX,y:event.clientY};mouseLabel=null;}else mouseLabel=label.dataset.facility||label.dataset.zone;interactSceneTarget(pickSceneTarget());});
      canvas.addEventListener('wheel',event=>{event.preventDefault();if(editor.open){const before=snapshotLayout();layoutCamera.viewHeight=THREE.MathUtils.clamp(layoutCamera.viewHeight*(event.deltaY>0?1.08:1/1.08),12,90);refreshCameraFields();resize();commitLayout(before);}else setZoom(zoomDistance+Math.sign(event.deltaY)*.05);},{passive:false});
      window.addEventListener('resize',()=>{cancelAreaTransition();resize();});
      canvas.addEventListener('webglcontextlost',event=>{event.preventDefault();clearKeys();$('error-message').textContent='3D画面暂时中断，请刷新页面重新开始。';$('error').classList.add('visible');});
      // 布局编辑器：参数与实际场景共用，导出时把参数写回同一个独立HTML。
      const round=n=>Math.round(n*1e6)/1e6||0;
      function objectTransform(object){return{position:object.position.toArray().map(round),rotation:[object.rotation.x,object.rotation.y,object.rotation.z].map(round),scale:object.scale.toArray().map(round),visible:object.visible};}
      const defaultObjects=new Map(editable.map(o=>[o.userData.editorId,objectTransform(o)]));
      const draftKey='beaconman-layout-v2-natural:'+location.pathname;
      const selectionBox=new THREE.BoxHelper(island,0xffbb40);selectionBox.visible=false;selectionBox.material.depthTest=false;selectionBox.material.transparent=true;selectionBox.material.opacity=.8;selectionBox.material.toneMapped=false;selectionBox.renderOrder=50;scene.add(selectionBox);
      function snapshotLayout(){return{version:2,sceneRevision:3,camera:{...layoutCamera},objects:Object.fromEntries(editable.map(o=>[o.userData.editorId,objectTransform(o)]))};}
      function validateLayout(value){
        if(!value||value.version!==2||!value.camera||!value.objects||Array.isArray(value.objects))throw new Error('请选择自然海岛版本的BeaconMan布局JSON');
        const revision=value.sceneRevision===undefined?2:value.sceneRevision;if(!Number.isInteger(revision)||revision<2||revision>3)throw new Error('布局场景版本不正确');
        const out={version:2,sceneRevision:3,camera:{...originalCamera},objects:{}};
        for(const [key,min,max]of[['yaw',-180,180],['pitch',20,80],['viewHeight',12,90],['targetX',-150,150],['targetZ',-150,150]]){
          const n=value.camera[key];if(typeof n!=='number'||!Number.isFinite(n)||n<min||n>max)throw new Error('镜头参数不正确：'+key);out.camera[key]=n;
        }
        for(const [id,t]of Object.entries(value.objects)){
          if(!editIds.has(id))continue;
          for(const key of ['position','rotation','scale'])if(!Array.isArray(t[key])||t[key].length!==3||t[key].some(n=>typeof n!=='number'||!Number.isFinite(n)))throw new Error('对象参数不正确：'+id);
          const nextScale=t.scale.map(n=>n*(revision<3&&id==='lighthouse-tower'?3:1)),maxScale=id==='lighthouse-tower'?30:10;
          if(t.position.some(n=>Math.abs(n)>200)||nextScale.some(n=>n<.1||n>maxScale)||t.rotation.some(n=>Math.abs(n)>Math.PI*20))throw new Error('对象参数超出范围：'+id);
          if(editIds.get(id).userData.editorKind==='region'&&(Math.abs(t.position[1])>.001||Math.abs(t.scale[1]-1)>.001||Math.abs(t.rotation[0])+Math.abs(t.rotation[2])>.001))throw new Error('区域需要保持在平面上');
          out.objects[id]={position:[...t.position],rotation:[...t.rotation],scale:nextScale,visible:t.visible!==false};
        }
        return out;
      }
      function applyLayout(value){
        const data=validateLayout(value);layoutCamera={...data.camera};
        for(const object of editable){const t=data.objects[object.userData.editorId]||defaultObjects.get(object.userData.editorId);object.position.fromArray(t.position);object.rotation.set(...t.rotation);object.scale.fromArray(t.scale);object.visible=t.visible;}
        island.updateMatrixWorld(true);zoomDistance=1;$('zoom').value=100;$('zoom-value').value='100%';resize();updateCamera(1);updateZones();refreshObjectFields();refreshCameraFields();
      }
      function saveDraft(){try{localStorage.setItem(draftKey,JSON.stringify(snapshotLayout()));$('ed-status').textContent='草稿已保存到本浏览器';}catch(e){$('ed-status').textContent='请导出HTML或JSON保存结果';}}
      function refreshHistory(){$('ed-undo').disabled=!editor.undo.length;$('ed-redo').disabled=!editor.redo.length;}
      function commitLayout(before){
        if(!before||JSON.stringify(before)===JSON.stringify(snapshotLayout()))return;
        editor.undo.push(before);if(editor.undo.length>40)editor.undo.shift();editor.redo=[];editor.pending=null;refreshHistory();saveDraft();
      }
      function historyStep(redo=false){
        const from=redo?editor.redo:editor.undo,to=redo?editor.undo:editor.redo;if(!from.length)return;
        to.push(snapshotLayout());applyLayout(from.pop());refreshHistory();saveDraft();
      }
      function refreshObjectFields(){
        const object=editor.selected;$('ed-transform').disabled=!object;$('ed-object').value=object?.userData.editorId||'';
        $('ed-object-name').textContent=object?object.name:'未选中对象';
        if(!object)return;
        const values={'ed-x':object.position.x,'ed-y':object.position.y,'ed-z':object.position.z,'ed-rotation':object.rotation.y*180/Math.PI,'ed-sx':object.scale.x,'ed-sy':object.scale.y,'ed-sz':object.scale.z};
        for(const [id,value]of Object.entries(values))if(document.activeElement!==$(id))$(id).value=Number(value.toFixed(3));
        const region=object.userData.editorKind==='region';$('ed-y').disabled=region;$('ed-sy').disabled=region;$('ed-visible').checked=object.visible;
        for(const id of['ed-sx','ed-sy','ed-sz'])$(id).max=object.userData.editorId==='lighthouse-tower'?30:10;
      }
      function refreshCameraFields(){
        for(const [id,key]of[['ed-yaw','yaw'],['ed-pitch','pitch'],['ed-view','viewHeight'],['ed-camera-x','targetX'],['ed-camera-z','targetZ']])if(document.activeElement!==$(id))$(id).value=layoutCamera[key];
        $('ed-yaw-value').value=layoutCamera.yaw.toFixed(1)+'°';$('ed-pitch-value').value=layoutCamera.pitch.toFixed(1)+'°';$('ed-view-value').value=layoutCamera.viewHeight.toFixed(1);
      }
      function selectObject(object){editor.selected=object;selectionBox.visible=editor.open&&!!object&&object.userData.editorKind!=='region';if(object){selectionBox.setFromObject(object);$('ed-status').textContent='已选中：'+object.name;}refreshObjectFields();}
      function setEditorMode(open){
        if(open&&window.beaconGameUI?.allowTutorial&&!window.beaconGameUI.allowTutorial('editor'))return;
        if(open&&currentArea)leaveArea();
        if(editor.pending){commitLayout(editor.pending);editor.pending=null;}clearKeys();editor.drag=null;
        if(open&&zoomDistance!==1){layoutCamera.viewHeight=THREE.MathUtils.clamp(layoutCamera.viewHeight*zoomDistance,12,90);zoomDistance=1;$('zoom').value=100;$('zoom-value').value='100%';}
        editor.open=open;$('layout-editor').hidden=!open;document.body.classList.toggle('editor-on',open);selectionBox.visible=open&&!!editor.selected&&editor.selected.userData.editorKind!=='region';canvas.classList.remove('dragging');
        if(!open)resolveCollisions();resize();updateCamera(1);updateZones();refreshCameraFields();refreshObjectFields();canvas.focus({preventScroll:true});
      }
      for(const [kind,label]of[['region','区域整体'],['forest','北侧边界'],['object','场景物件']]){
        const group=document.createElement('optgroup');group.label=label;
        for(const object of editable.filter(o=>o.userData.editorKind===kind)){const option=document.createElement('option');option.value=object.userData.editorId;option.textContent=object.name;group.appendChild(option);}$('ed-object').appendChild(group);
      }
      $('open-editor').addEventListener('click',()=>setEditorMode(true));$('ed-play').addEventListener('click',()=>setEditorMode(false));
      $('ed-object').addEventListener('change',event=>{const object=editIds.get(event.target.value)||null;if(object)$('ed-pick').value=object.userData.editorKind==='object'?'object':'region';selectObject(object);});
      $('ed-undo').addEventListener('click',()=>historyStep());$('ed-redo').addEventListener('click',()=>historyStep(true));
      $('ed-reset-object').addEventListener('click',()=>{if(!editor.selected)return;const before=snapshotLayout(),t=defaultObjects.get(editor.selected.userData.editorId);editor.selected.position.fromArray(t.position);editor.selected.rotation.set(...t.rotation);editor.selected.scale.fromArray(t.scale);editor.selected.visible=t.visible;island.updateMatrixWorld(true);refreshObjectFields();commitLayout(before);});
      const objectFields=['ed-x','ed-y','ed-z','ed-rotation','ed-sx','ed-sy','ed-sz'];
      for(const id of objectFields){
        $(id).addEventListener('focus',()=>{editor.pending=snapshotLayout();});
        $(id).addEventListener('input',()=>{
          const o=editor.selected,n=Number($(id).value);if(!o||$(id).value===''||!Number.isFinite(n))return;
          if(id==='ed-rotation')o.rotation.y=THREE.MathUtils.clamp(n,-3600,3600)*Math.PI/180;
          else if(id.startsWith('ed-s'))o.scale[id.slice(-1)]=THREE.MathUtils.clamp(n,.1,o.userData.editorId==='lighthouse-tower'?30:10);
          else o.position[id.slice(-1)]=THREE.MathUtils.clamp(n,-200,200);
          island.updateMatrixWorld(true);updateZones();
        });
        $(id).addEventListener('change',()=>{commitLayout(editor.pending);editor.pending=null;refreshObjectFields();});
      }
      $('ed-visible').addEventListener('change',event=>{if(!editor.selected)return;const before=snapshotLayout();editor.selected.visible=event.target.checked;updateZones();commitLayout(before);});
      const cameraFields=[['ed-yaw','yaw',-180,180],['ed-pitch','pitch',20,80],['ed-view','viewHeight',12,90],['ed-camera-x','targetX',-150,150],['ed-camera-z','targetZ',-150,150]];
      for(const [id,key,min,max]of cameraFields){
        $(id).addEventListener('focus',()=>{editor.pending=snapshotLayout();});
        $(id).addEventListener('pointerdown',()=>{if(!editor.pending)editor.pending=snapshotLayout();});
        $(id).addEventListener('input',()=>{if($(id).value==='')return;const n=Number($(id).value);if(!Number.isFinite(n))return;layoutCamera[key]=THREE.MathUtils.clamp(n,min,max);updateCamera(1);resize();refreshCameraFields();updateZones();});
        $(id).addEventListener('change',()=>{commitLayout(editor.pending);editor.pending=null;});
      }
      $('ed-original-camera').addEventListener('click',()=>{const before=snapshotLayout();layoutCamera={...originalCamera};updateCamera(1);resize();refreshCameraFields();commitLayout(before);});
      $('ed-fit-camera').addEventListener('click',()=>{const before=snapshotLayout();layoutCamera.viewHeight=52;layoutCamera.targetX=0;layoutCamera.targetZ=-1.5;updateCamera(1);resize();refreshCameraFields();commitLayout(before);});
      function download(name,type,text){const url=URL.createObjectURL(new Blob([text],{type})),a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
      $('ed-export-json').addEventListener('click',()=>{download('beaconman-layout.json','application/json;charset=utf-8',JSON.stringify(snapshotLayout(),null,2));$('ed-status').textContent='已导出布局JSON';});
      $('ed-export-html').addEventListener('click',async()=>{
        const json=JSON.stringify(snapshotLayout()).replace(/</g,'\\u003c');
        try{
        const response=await fetch("./assets/offline-source-757d5315dbc1bb0a.txt");if(!response.ok)throw Error('离线文件加载失败');
        const offlineSource=await response.text();
        const result=offlineSource.replace(/(<script id="beacon-layout"[^>]*>)[\s\S]*?(<\/script>)/,(_match,start,end)=>start+json+end);
        download('BeaconMan-layout.html','text/html;charset=utf-8',result);$('ed-status').textContent='已导出独立可玩HTML';
        }catch(error){$('ed-status').textContent='导出失败，请重试。';console.error(error);}
      });
      $('ed-export-quick').addEventListener('click',()=>$('ed-export-html').click());
      $('ed-import').addEventListener('click',()=>$('ed-file').click());
      $('ed-file').addEventListener('change',async event=>{const file=event.target.files[0];if(!file)return;try{const data=validateLayout(JSON.parse(await file.text())),before=snapshotLayout();applyLayout(data);commitLayout(before);showToast('布局已导入');}catch(error){showToast('导入失败：'+error.message);}event.target.value='';});
      window.addEventListener('keydown',event=>{
        if(!editor.open)return;
        if((event.ctrlKey||event.metaKey)&&event.code==='KeyZ'){event.preventDefault();if(!event.repeat)historyStep(event.shiftKey);}
        if((event.ctrlKey||event.metaKey)&&event.code==='KeyY'){event.preventDefault();if(!event.repeat)historyStep(true);}
        if(event.code==='Escape'){event.preventDefault();selectObject(null);}
      });
      const raycaster=new THREE.Raycaster(),pointer=new THREE.Vector2(),dragPlane=new THREE.Plane(new THREE.Vector3(0,1,0),0),groundPoint=new THREE.Vector3();
      function pointerRay(event){pointer.set((event.clientX-viewport.left)/viewport.width*2-1,-(event.clientY-viewport.top)/viewport.height*2+1);raycaster.setFromCamera(pointer,camera);return raycaster.ray.intersectPlane(dragPlane,groundPoint);}
      function pickObject(){
        for(const hit of raycaster.intersectObjects(island.children,true)){
          let node=hit.object,chosen=null,hidden=false;
          while(node&&node!==island){if(node===player||node===blob||!node.visible)hidden=true;if(node.userData.editorId&&!chosen){if($('ed-pick').value==='object'||['region','forest'].includes(node.userData.editorKind))chosen=node;}node=node.parent;}
          if(chosen&&!hidden)return chosen;
        }return null;
      }
      canvas.addEventListener('contextmenu',event=>{if(editor.open)event.preventDefault();});
      canvas.addEventListener('pointerdown',event=>{
        if(!editor.open||!pointerRay(event))return;event.preventDefault();
        const before=snapshotLayout(),point=groundPoint.clone();
        if(event.button===1||event.button===2)editor.drag={kind:'camera',point,before,camera:{...layoutCamera}};
        else if(event.button===0){const object=pickObject();selectObject(object);if(object){const position=object.getWorldPosition(new THREE.Vector3());editor.drag={kind:'object',object,offset:position.sub(point),before};}}
        if(editor.drag){canvas.setPointerCapture(event.pointerId);canvas.classList.add('dragging');}
      });
      canvas.addEventListener('pointermove',event=>{
        if(!editor.open||!editor.drag||!pointerRay(event))return;const drag=editor.drag;
        if(drag.kind==='camera'){const delta=groundPoint.clone().sub(drag.point);layoutCamera.targetX=THREE.MathUtils.clamp(layoutCamera.targetX-delta.x,-150,150);layoutCamera.targetZ=THREE.MathUtils.clamp(layoutCamera.targetZ-delta.z,-150,150);updateCamera(1);refreshCameraFields();}
        else {const local=groundPoint.clone().add(drag.offset);drag.object.parent.worldToLocal(local);drag.object.position.x=local.x;drag.object.position.z=local.z;island.updateMatrixWorld(true);refreshObjectFields();}
        updateZones();
      });
      function finishDrag(event){if(!editor.drag)return;const before=editor.drag.before;editor.drag=null;canvas.classList.remove('dragging');if(canvas.hasPointerCapture(event.pointerId))canvas.releasePointerCapture(event.pointerId);commitLayout(before);}
      canvas.addEventListener('pointerup',finishDrag);canvas.addEventListener('pointercancel',finishDrag);
      function endDragOnBlur(){if(editor.drag){const before=editor.drag.before;editor.drag=null;canvas.classList.remove('dragging');commitLayout(before);}}
      window.addEventListener('blur',endDragOnBlur);
      let startupLayout=JSON.parse($('beacon-layout').textContent);
      try{const saved=localStorage.getItem(draftKey);if(saved)startupLayout=validateLayout(JSON.parse(saved));}catch(error){console.warn('未加载布局草稿：'+error.message);}
      applyLayout(startupLayout);refreshHistory();
      areaWorld=window.BeaconAreas.create({THREE,materials:palette,sourceZones:zones});
      const movement=new THREE.Vector3();
      function frame(time){
        requestAnimationFrame(frame);
        const dt=lastTime?Math.min((time-lastTime)/1000,.05):0;lastTime=time;elapsed+=dt;frames++;
        waterUniforms.time.value=elapsed;
        const horizontal=Number(held.has('KeyD')||held.has('ArrowRight'))-Number(held.has('KeyA')||held.has('ArrowLeft'));
        const vertical=Number(held.has('KeyW')||held.has('ArrowUp'))-Number(held.has('KeyS')||held.has('ArrowDown'));
        const yaw=layoutCamera.yaw*Math.PI/180;
        movement.set(horizontal*Math.cos(yaw)-vertical*Math.sin(yaw),0,-horizontal*Math.sin(yaw)-vertical*Math.cos(yaw));
        if(autoWalk&&sceneInputAllowed()){
          if(targetDistance(autoWalk.target,player.position)<=autoWalk.reach&&nearestTarget(player.position)===autoWalk.target){const target=autoWalk.target;autoWalk=null;executeSceneTarget(target);}
          else{while(autoWalk?.path.length&&Math.hypot(autoWalk.path[0].x-player.position.x,autoWalk.path[0].z-player.position.z)<.075)autoWalk.path.shift();if(autoWalk?.path.length)movement.set(autoWalk.path[0].x-player.position.x,0,autoWalk.path[0].z-player.position.z);else autoWalk=null;}
        }
        if(areaTransition||editor.open||window.beaconGameUI?.isOpen())movement.set(0,0,0);
        const moving=movement.lengthSq()>0;
        setRunning(moving&&(held.has('ShiftLeft')||held.has('ShiftRight')));
        if(moving){
          const limit=autoWalk?movement.length():Infinity,beforeX=player.position.x,beforeZ=player.position.z;movement.normalize();
          const distance=Math.min(limit,4.8*speedScale*(running?1.5:1)*dt);
          player.position.addScaledVector(movement,distance);resolveCollisions();
          if(autoWalk){autoWalk.stuck=Math.hypot(player.position.x-beforeX,player.position.z-beforeZ)<.0001?autoWalk.stuck+dt:0;if(autoWalk.stuck>.8){autoWalk=null;showToast('道路被挡住了，请换个方向靠近。');}}
          const targetHeading=Math.atan2(movement.x,movement.z);
          heading+=Math.atan2(Math.sin(targetHeading-heading),Math.cos(targetHeading-heading))*(1-Math.exp(-18*dt));
          stride+=dt*10*speedScale*(running?1.25:1);
        }
        walkBlend+=(Number(moving)-walkBlend)*(1-Math.exp(-15*dt));
        player.rotation.y=heading;
        leftLeg.rotation.x=Math.sin(stride)*(running?.78:.55)*walkBlend;rightLeg.rotation.x=-leftLeg.rotation.x;
        leftArm.rotation.x=-Math.sin(stride)*(running?.7:.46)*walkBlend;rightArm.rotation.x=-leftArm.rotation.x;
        body.position.y=Math.abs(Math.sin(stride))*(running?.09:.055)*walkBlend+Math.sin(elapsed*2)*.012*(1-walkBlend);
        body.rotation.x=THREE.MathUtils.lerp(body.rotation.x,running?.12:0,1-Math.exp(-10*dt));
        body.rotation.z=Math.sin(stride)*.018*walkBlend;
        if(facilityWorking){leftArm.rotation.x=-.8+Math.sin(elapsed*24)*.22;rightArm.rotation.x=-1.3+Math.sin(elapsed*24)*.5;body.rotation.x=.16;body.position.y+=Math.sin(elapsed*24)*.035;}
        if(sweep.visible)sweep.rotation.y=elapsed*.25;
        blob.position.x=player.position.x;blob.position.z=player.position.z;blob.position.y=player.position.y+.035;
        updateCamera(1-Math.exp(-4.5*dt));
        updateZones();
        if(editor.open&&editor.selected)selectionBox.update();
        if(time>toastUntil)$('toast').classList.remove('show');
        renderer.render(currentArea?currentArea.scene:scene,camera);
      }
      // 只读状态用于操作验证；正常游玩不需要控制台。
      Object.defineProperty(window,'beaconDemo',{value:{
        getState:()=>({position:{x:player.position.x,z:player.position.z},heading,speedScale,baseSpeed:4.8*speedScale,running,runMultiplier:1.5,zoomDistance,follow,keys:[...held],bounds:{...bounds},nearZone:nearZone?.id||null,lastEnteredZone,entryCount,cameraTarget:cameraTarget.toArray(),frames,zones:zones.map(z=>({id:z.id,name:z.name,minX:z.minX,maxX:z.maxX,minZ:z.minZ,maxZ:z.maxZ,active:z===nearZone,outlineOpacity:z.edgeMaterial.opacity})),ready:true}),
        projectPlayer:()=>{const p=player.position.clone().add(new THREE.Vector3(0,1,0));island.localToWorld(p);p.project(camera);return{x:viewport.left+(p.x+1)*viewport.width/2,y:viewport.top+(1-p.y)*viewport.height/2};},
        projectMapPoint:(x,y,z)=>{const p=new THREE.Vector3(x,y,z);island.localToWorld(p);p.project(camera);return{x:viewport.left+(p.x+1)*viewport.width/2,y:viewport.top+(1-p.y)*viewport.height/2};},
        getLayout:()=>snapshotLayout(),getGeometry:()=>({coast,walkOutline,northernExtension,zones:zones.map(z=>({id:z.id,points:zoneMetrics(z)}))}),getEditorState:()=>({open:editor.open,selected:editor.selected?.userData.editorId||null,objects:editable.map(o=>({id:o.userData.editorId,name:o.name,kind:o.userData.editorKind})),camera:{...layoutCamera},mapRotation:island.rotation.y})
      }});
      Object.defineProperty(window,'beaconWorld',{value:{projectPlayer:()=>{player.updateWorldMatrix(true,false);const p=player.localToWorld(new THREE.Vector3(0,1.2,0)).project(camera);return{x:viewport.left+(p.x+1)*viewport.width/2,y:viewport.top+(1-p.y)*viewport.height/2};},getState:()=>({area:currentArea?.id||null,transitioning:!!areaTransition,transition:areaTransition?{direction:areaTransition.direction,progress:areaTransition.progress}:null,dockShipVisible:dockBoat.visible,nearFacility:nearFacility?.id||null,hovered:hovered?.id||null,navigation:autoWalk?{target:autoWalk.target.id,area:autoWalk.area,remaining:autoWalk.path.length}:null,position:{x:player.position.x,z:player.position.z},working:facilityWorking,workPose:facilityWorking?{leftArm:leftArm.rotation.x,rightArm:rightArm.rotation.x,body:body.rotation.x}:null}),projectPoint:(x,y,z)=>{const p=new THREE.Vector3(x,y,z);if(!currentArea)island.localToWorld(p);p.project(camera);return{x:viewport.left+(p.x+1)*viewport.width/2,y:viewport.top+(1-p.y)*viewport.height/2};},getAreas:()=>areaWorld.info()}});
      island.updateMatrixWorld(true);resize();reset();$('toast').classList.remove('show');canvas.focus({preventScroll:true});requestAnimationFrame(frame);
    } catch(error){
      console.error(error);$('error-message').textContent='3D画面未能启动：'+error.message+' 请尝试使用开启硬件加速的Chrome或Edge。';$('error').classList.add('visible');
    }
  })();
  