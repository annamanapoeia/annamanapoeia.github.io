const C=require('./core.js'),A=require('assert');
const S=(t,a='X')=>({title:t,artist:a});
const w=C.newWeb('t'); const go=(...l)=>{l.forEach(x=>C.append(w,S(x)));return C.push(w)};
A.equal(go('A','B','C').status,'saved');
A.equal(go('A','B').status,'redundant');           // pure navigation
A.equal(go('C','B','A').status,'saved');           // reverse is new
A.equal(go('X','B','Y').status,'saved');
const id=t=>C.findSong(w,S(t)).id, br=t=>C.branches(w,id(t)).map(b=>b.song.title).sort().join('');
A.equal(br('A'),'B'); A.equal(br('B'),'ACY'); A.equal(br('Y'),'');
A.equal(go('A','B','Y').status,'redundant');       // crossing paths is browsing
let r=go('A','B','C','Z'); A.equal(r.status,'saved'); A.equal(r.path.songs.length,4); A.equal(r.stepsAdded,1);
A.equal(Object.keys(w.songs).length,6);
C.append(w,S('A')); A.equal(C.append(w,S('A')),false); w.draft=[];
const k=(t,a)=>C.songKey(S(t,a));
A.equal(k('Heroes - 2017 Remaster','David Bowie'),k('“Heroes”','David Bowie'));
A.equal(k('Dreams (Live at X)','The Cure'),k('dreams','Cure'));
A.equal(k('Song (feat. Y)','Z feat. Y'),k('Song','Z'));
A.notEqual(k('Hurt','Johnny Cash'),k('Hurt','Nine Inch Nails'));
A.notEqual(k('Alive','P'),k('Live','P'));
A.notEqual(k('さくら','P'),k('花','P'));
A.equal(C.cleanTitle('(Everything I Do) I Do It for You'),'(Everything I Do) I Do It for You');
const [i]=C.importText(JSON.stringify(C.exportWeb(w)));
A.deepEqual(i.paths.map(p=>p.songs.map(x=>i.songs[x].title).join('')),w.paths.map(p=>p.songs.map(x=>w.songs[x].title).join('')));
A.equal(i.nextPath,w.nextPath); A.equal(C.importText(JSON.stringify(C.exportAll([w,i]))).length,2);
for(const b of ['{','{}','null','{"format":"songpath-web","songs":[],"paths":[{"songs":["q","r"]}]}']) A.throws(()=>C.importText(b));
let p=C.parsePlaylist('1. Dreams - Fleetwood Mac\nHurt by Johnny Cash\nA\nnope\n99 Problems - Jay-Z\nHeroes - 2017 Remaster - David Bowie','title',w);
A.equal(p[0].song.artist,'Fleetwood Mac');A.equal(p[1].song.title,'Hurt');A.equal(p[2].song.title,'A');A.ok(p[3].error);A.equal(p[4].song.title,'99 Problems');A.equal(k(p[5].song.title,'D'),k('Heroes','D'));
console.log('rules ok');
(async()=>{ if(!process.argv[2])return; for(const q of ['bohemian rhapsody queen','dreams fleetwood mac','running up that hill','hurt by johnny cash',"don't stop me now",'teardrop massive att','stand by me','dreams']){
 for(const wild of [false,true]){let d;for(let n=0;n<6;n++){const r=await fetch('https://musicbrainz.org/ws/2/recording?fmt=json&limit=100&query='+encodeURIComponent(C.mbQuery(q,wild)),{headers:{'User-Agent':'SongPathsPrototype/0.1 (concept prototype)'}});if(r.ok){d=await r.json();break} await new Promise(s=>setTimeout(s,1500))}
 await new Promise(s=>setTimeout(s,1100)); if(!d){console.log(q,'FAILED');break}
 if(d.count||wild){console.log('##',q,wild,d.count,C.rankResults(d,q).slice(0,4).map(s=>`${s.title} / ${s.artist} / ${s.album}`));break}}}})();
{const a=C.newWeb('A'),b=C.newWeb('B'),c=C.newWeb('C');const g=(w,...l)=>{l.forEach(x=>C.append(w,S(x)));return C.push(w)};
g(a,'P','Q','R');g(a,'R','S');g(b,'P','Q','R');g(b,'Z','q','Y');g(b,'Y','R','S');g(c,'S','P');
const before=JSON.stringify([a,b,c]),all=[a,b,c],u=C.union(all),m=C.combine(all,'M');
A.equal(JSON.stringify(all),before);A.equal(u.shared,4);A.equal(u.paths.length,5);A.equal(Object.keys(u.songs).length,6);
const next=(w,t)=>C.branches(w,C.findSong(w,S(t)).id).map(x=>x.song.title).sort().join('');
A.equal(next(u,'Q'),'RY');A.equal(next(u,'S'),'P');A.equal(next(m,'Q'),'RY');A.equal(new Set(u.paths.map(p=>p.name)).size,5);
const st=w=>w.paths.flatMap(p=>p.songs.slice(1).map((x,i)=>C.songKey(w.songs[p.songs[i]])+'>'+C.songKey(w.songs[x])));
const src=new Set(all.flatMap(st));for(const w of [u,m]){A.ok(st(w).every(x=>src.has(x)));A.equal(new Set(st(w)).size,src.size);}
A.equal(Object.keys(C.union([]).songs).length,0);
const gr=C.graph(u);A.equal(gr.nodes.length,6);A.equal(gr.edges.length,src.size);A.ok(gr.edges.every(e=>src.has(e.join('>'))));
// Pushing from a merged view: known steps save nothing; new ones go only to the chosen web.
['R','S','P'].forEach(x=>C.append(u,S(x)));A.equal(C.pushTo(u,a).status,'redundant');A.equal(JSON.stringify(all),before);
['Y','R','New'].forEach(x=>C.append(u,S(x)));const r=C.pushTo(u,a);A.equal(r.stepsAdded,1);A.equal(r.songsAdded,1);
A.equal(JSON.stringify([b,c]),JSON.stringify(JSON.parse(before).slice(1)));A.equal(next(a,'R'),'NewS');A.equal(Object.keys(a.songs).length,6);
A.ok(C.sameWeb(a,C.importText(JSON.stringify(C.exportWeb(a)))[0]));A.ok(!C.sameWeb(a,b));
A.equal(C.exportWeb(a).format,'orions-belt-web');for(const n of ['orions-belt','hypnosphere','songpath']){A.equal(C.importText(JSON.stringify({...C.exportWeb(a),format:n+'-web'})).length,1);A.equal(C.importText(JSON.stringify({format:n+'-backup',webs:[C.exportWeb(a)]})).length,1);}console.log('webs ok',u.paths.map(p=>p.name));}
{const read=f=>require('fs').readFileSync(__dirname+'/'+f,'utf8'),html=read('index.html'),win={},title=html.match(/<title>(.*?)<\/title>/)[1].replace(/&amp;/g,'&');
new Function('window','document',html.split('<script>')[1].split('</script>')[0])(win,{title});const s=win.SITE,m=JSON.parse(read('manifest.webmanifest'));
A.equal(m.name,title,'manifest.webmanifest: name should match <title>');A.equal(m.background_color,s.colors.background,'manifest.webmanifest: background_color should match the settings');
Object.entries(s.colors).forEach(([k,v])=>A.match(v,/^#[0-9a-f]{6}$/i,k+' should be a six-digit hex color'));
A.ok(s.lyricLines===undefined||Number.isInteger(s.lyricLines)&&s.lyricLines>=0,'lyricLines should be a whole number, 0 or more');
A.match(String(s.online&&s.online.directory||''),/^\S*$/,'online.directory should be an address, or empty');A.ok(Array.isArray(s.online&&s.online.blocked||[]),'online.blocked should be a list');
(s.online&&s.online.relays||[]).forEach(u=>A.match(u,/^wss:\/\/[^\s]+$/,'Relays should start with wss://'));Object.values(s.online&&s.online.people||{}).forEach(v=>A.match(v,/^#[0-9a-f]{6}$/i,'online.people should be six-digit hex colors'));A.ok(Object.keys(s.online&&s.online.people||{}).length<9,'online.people can have up to 8 colors');
s.songs.forEach(x=>A.ok(x[0]&&x[1],'Every starter song needs a title and an artist'));
if(s.songs.length){const w=C.starterWeb(s.songs);A.equal(w.paths.length,1);A.equal(w.paths[0].songs.length,s.songs.length,'The same song is listed twice in a row');}console.log('settings ok');}
{const R=(trackName,artistName,plainLyrics,x)=>({trackName,artistName,plainLyrics,...x}),s=(title,artist)=>({title,artist}),p=(r,a,b)=>C.pickLyrics(r,s(a,b),2);
A.deepEqual(p([R('Song (Live)','The Band','[Verse]\na\n\nb\nc')],'Song','Band'),{lines:['a','b'],more:true});
A.equal(p([R('Song','Queen Latifah','a')],'Song','Queen'),null);A.equal(p([R('Other','Queen','a')],'Song','Queen'),null);A.equal(p(null,'Song','Queen'),null);
A.deepEqual(p([R('Box','REZZ, Someone','wrong'),R('Box','REZZ × Subtronics','right')],'Box','REZZ × Subtronics'),{lines:['right'],more:false});
A.deepEqual(p([R('Box','REZZ, Subtronics',null,{syncedLyrics:'[00:01.20] a\n[00:02.00] '})],'Box','REZZ × Subtronics'),{lines:['a'],more:false});
A.deepEqual(p([R('Song','A',null,{instrumental:true})],'Song','A'),{instrumental:true});console.log('lyrics ok');}
(async()=>{const Z=require('./zip.js'),b=async x=>new Uint8Array(await x.arrayBuffer()),f=[{name:'a.json',text:'{"x":"é★"}'},{name:'b.json',text:''}];
const z=await b(Z.make(f));A.ok(Z.isZip(z));A.deepEqual(await Z.read(z),f);A.deepEqual(await Z.read(await b(Z.make([]))),[]);
const bad=z.slice();bad[38]^=1;await A.rejects(Z.read(bad),/damaged/);await A.rejects(Z.read(z.slice(0,-30)),/damaged/);console.log('bundles ok');})().catch(e=>{console.error(e);process.exit(1)});

{const w=C.newWeb('T'),a=S('One'),b=S('Two');C.append(w,a);C.append(w,b);C.push(w);const f=(w,t)=>C.findSong(w,S(t)),iso=/^\d{4}-\d\d-\d\dT/;A.match(f(w,'One').addedAt,iso);A.match(w.paths[0].createdAt,iso);
f(w,'One').addedAt='2020-01-02T00:00:00.000Z';C.append(w,a);C.append(w,S('Three'));C.push(w);A.equal(f(w,'One').addedAt,'2020-01-02T00:00:00.000Z','The first push time never changes');
const back=C.importText(JSON.stringify(C.exportWeb(w)))[0];A.equal(f(back,'One').addedAt,'2020-01-02T00:00:00.000Z');
const old=JSON.parse(JSON.stringify(C.exportWeb(w)));old.songs.forEach(s=>delete s.addedAt);old.paths[0].createdAt='2021-05-05T00:00:00.000Z';A.equal(f(C.importText(JSON.stringify(old))[0],'One').addedAt,'2021-05-05T00:00:00.000Z');old.songs[0].addedAt='<b>';C.importText(JSON.stringify(old));
A.equal(C.findSong(C.union([C.importText(JSON.stringify(old))[0],w]),S('One')).addedAt,'2020-01-02T00:00:00.000Z');console.log('dates ok');}
{const m=(id,by,at,x)=>({id,by,at,name:by,color:0,...x}),p=l=>l.map(t=>S(t)),w=C.roomWeb([m('b','Ben',2e12,{type:'push',paths:[p(['A','B']),p(['B','C'])]}),m('a','Ana',1e12,{type:'push',paths:[p(['A','B'])]}),m('c','Ana',3e12,{type:'remove',ids:['b:1','a:0']})],'R',[]);
A.equal(w.paths.map(x=>x.id).join(),'b:0,b:1','Only your own paths can be removed');A.equal(w.paths[0].who,'Ben');A.equal(C.roomWeb([m('a','Ana',1e12,{type:'push',paths:[p(['A','B'])]})],'R',['a:0']).paths.length,0);console.log('shared webs ok');}
{const w=C.newWeb('Log'),add=(t,how)=>C.append(w,S(t),how),how=()=>w.log.map(x=>w.songs[x.song].title+':'+x.how+':'+(x.after?w.songs[x.after].title:'')).join();
add('A','searched');add('B','searched');A.equal(C.push(w).status,'saved');A.equal(how(),'A:searched:,B:searched:A');
add('A','searched');add('B','searched');A.equal(C.push(w).status,'logged','A searched repeat is logged');A.equal(w.paths.length,1);A.equal(w.log.length,4);
add('A','clicked');add('B','clicked');A.equal(C.push(w).status,'redundant','Exploring is not logged');A.equal(w.log.length,4);w.log=[];
add('A','clicked');add('B','clicked');add('C','searched');add('D','searched');C.push(w);A.equal(how(),'B:branch:A,C:searched:B,D:searched:C','A branch starts at the last explored song');w.log=[];
add('A','clicked');add('D','clicked');C.push(w);A.equal(how(),'A:branch:','A new step between explored songs starts a branch');w.log=[];
add('X');add('Y');C.push(w);A.equal(w.log.length,0,'Pasted songs are not logged');
add('A','clicked');add('B','searched');C.push(w);A.equal(how(),'A:branch:,B:searched:A');A.ok(!Object.values(w.songs).some(s=>'how' in s));
const back=C.importText(JSON.stringify(C.exportWeb(w)))[0];A.equal(back.log.length,2);A.equal(back.log[0].how,'branch');A.equal(C.union([w,back]).log.length,2,'Copies of an entry count once');
C.dropSongs(w,[w.log[0].song]);A.equal(w.log.length,0);
const p=(a,b)=>[{...S('A'),log:a},{...S('B'),log:b}],m=(id,by,at,x)=>({id,by,at,name:by,color:0,...x}),r=[m('a','Ana',1e12,{type:'push',paths:[p('searched','searched')]}),m('b','Ben',2e12,{type:'push',paths:[p('branch','searched')]})],q=C.roomWeb(r,'R');
A.equal(q.paths.length,1);A.equal(q.log.length,4);A.equal(q.paths[0].again[0].id,'b:0');A.equal(C.roomWeb(r.concat(m('c','Ben',3e12,{type:'remove',ids:['b:0']})),'R').log.length,2);console.log('push log ok');}
// Fixed examples: secret key 0101…01, web public ID 0202…02.
(async()=>{const N=require('./net.js'),V={"code":"obc1_42uZ70V-MzGTPtF5RSukPSMLuWs","pid":"obp1_G4TFVnsSZECZXT7VqroFZdceGDRgSBn_nBf16dXdB4_7rpwH","wid":"obw1_G4TFVnsSZECZXT7VqroFZdceGDRgSBn_nBf16dXdB4825apf-s6en71RaNo","proof":"obs1_obp1_G4TFVnsSZECZXT7VqroFZdceGDRgSBn_nBf16dXdB4_7rpwH.obc1_42uZ70V-MzGTPtF5RSukPSMLuWs.q14X6gY1bhm8aNMPi7JlxGgiRky-xedoDlbvfFbxDBaJMnZ0c3e1MWh6Lb9ItAvdiE_V_z3YgTPE_BFHGV9K2Q","web":"obs1_obw1_G4TFVnsSZECZXT7VqroFZdceGDRgSBn_nBf16dXdB4825apf-s6en71RaNo.obc1_42uZ70V-MzGTPtF5RSukPSMLuWs.9ssOf4KVPa16E5dR5OV8gBUo0b7kL-Gb-63E8IMy9Ey6EaG0UB2nmfZw6bQ_hvGdt-Tbr1LN1WzBduPSC0SL5g"},k='01'.repeat(32),web='02'.repeat(32),other='03'.repeat(32);await N.ready();
A.equal(await N.idOf(N.pubOf(k)),V.pid);A.equal(await N.idOf(N.pubOf(k),web),V.wid);A.equal((await N.checkProof('Here: '+V.proof+'\n',V.code)).id,V.pid);
const w=await N.checkProof(V.web,V.code);A.equal(w.kind,'web');A.ok(await N.inWeb(w,web));A.ok(!await N.inWeb(w,other));
const c=await N.newCheck();A.equal((await N.checkProof(await N.prove(k,web,c),c)).id,V.wid);A.equal(await N.checkProof(V.proof,c),null,'A proof only answers its own code');
A.equal(await N.checkProof(V.web.replace(V.wid,V.pid),V.code),null,'Key types can’t be swapped');A.equal(await N.checkProof(V.proof.replace(V.pid,V.wid),V.code),null);
A.equal(await N.checkProof(V.proof.replace(V.pid,await N.idOf(N.pubOf(N.newKey()))),V.code),null);A.equal(await N.prove(k,null,V.code.slice(0,-1)),null);
const wr=N.newRoom('T & x'),b=await N.webCode(k,wr);A.deepEqual(await N.readWebCode(b),{key:k,room:{read:wr.read,name:wr.name,add:wr.add,id:wr.id}});A.equal(await N.readWebCode(b.split('.')[0]+'.'+N.invite(N.newRoom('Z'),true)),null);A.equal((await N.readWebCode(await N.webCode(k,{...wr,add:undefined}))).room.add,undefined);A.equal(await N.readBackup(b),null);A.equal(await N.readWebCode(await N.backupCode(k)),null);A.equal(await N.readBackup(await N.backupCode(k)),k);
const r=N.newRoom('A & B.c');A.equal(N.readInvite('#join='+N.invite(r,false)).owner,undefined);r.owner=V.wid;const i=N.readInvite('#join='+N.invite(r,true));A.equal(i.owner,V.wid);A.equal(i.name,r.name);console.log('identity ok');})().catch(e=>{console.error(e);process.exit(1)});
A.equal(C.PROTOCOL,'ob-hypnosphere 1.1');A.equal(C.exportWeb(C.newWeb('P')).protocol,C.PROTOCOL);A.ok(require('fs').readFileSync(__dirname+'/README.md','utf8').includes('version 1.1 of the **ob-hypnosphere** protocol'));
// Where others see someone with an unfinished branch.
{const w=C.newWeb('b'),S=(t,h)=>C.append(w,{title:t,artist:'x'},h);['A','B','C'].forEach(t=>S(t));C.push(w);const id=t=>Object.values(w.songs).find(s=>s.title===t).id;
S('A');S('B');A.equal(C.branchStart(w),null);S('New');A.equal(C.branchStart(w),id('B'));S('C');S('Newer');A.equal(C.branchStart(w),id('B'));
w.draft=[];S('New');A.equal(C.branchStart(w),null);S('A');A.equal(C.branchStart(w),'');console.log('branch start ok');}
{const w=C.newWeb('j');[['A','C'],['B','C'],['C','D']].forEach(p=>{p.forEach(t=>C.append(w,{title:t,artist:'x'}));C.push(w)});const c=C.findSong(w,{title:'C',artist:'x'}).id;
A.equal(C.leadsIn(w,c).map(s=>s.title).sort().join(''),'AB');console.log('jumps ok');}
// Public listings: search, signatures, and what's refused.
{const L=(name,about,tags,at)=>({name,about,tags,at}),l=[L('Rainy day','slow songs',['indie rock'],1),L('Gym','rock for running',[],2),L('Rock','',['x'],3)],f=q=>C.searchListings(l,q).map(x=>x.name).join();
A.equal(f(''),'Rock,Gym,Rainy day');A.equal(f('rock'),'Rock,Rainy day,Gym');A.equal(f('#Indie'),'Rainy day');A.equal(f('rock running'),'Gym');A.equal(f('zzz'),'');
(async()=>{const N=require('./net.js');await N.ready();const S='a.example',r=N.newRoom('Trip'),k=N.newKey(),me=N.newKey(),lk=await N.listingKey(S,r.id,me),info={name:'Trip\u202e',about:'x'.repeat(400),tags:'#Rock, rock, Lo-Fi',canAdd:false};
let e=await N.makeListing(S,r,info,lk,{key:me},null),o=await N.readListing(S,e);A.equal(o.name,'Trip');A.equal(o.about.length,300);A.deepEqual(o.tags,['rock','lo-fi']);A.equal(o.canAdd,false);A.ok(!e.content.includes(r.add));A.equal(o.by,await N.idOf(N.pubOf(me)));
A.equal(await N.readListing('b.example',e),null);A.equal(await N.readListing(S,{...e,content:e.content.replace('Trip','Trap')}),null);
const w=await N.makeListing(S,r,{...info,canAdd:true},lk,{key:k,room:r.id},e),p=await N.readListing(S,w);A.ok(p.canAdd&&/^obw1_/.test(p.by)&&w.created_at>e.created_at);
const fake=await N.makeListing(S,{...r,add:N.newKey()},info,lk,null,null);A.equal(await N.readListing(S,fake),null,'Only someone with the adding key can list a web');
A.ok((await N.readListing(S,await N.dropListing(S,r.id,lk,w))).gone);console.log('listings ok');})().catch(x=>{console.error(x);process.exit(1)});}
// Duplicate routes: a path with no new steps is never listed.
{const s=t=>({title:t,artist:'X'}),m=(id,by,t,...p)=>({id,by,name:by,color:0,at:t,type:'push',paths:[p.map(s)]}),a=m('1','ann',1,'A','B','C'),b={...m('2','bob',2,'B','C')};b.paths[0][0].log='searched';
let r=C.roomWeb([a,b],'R');A.equal(r.paths.length,1,'Part of a longer path');A.equal(r.log.length,1,'Still logged');A.deepEqual(r.paths[0].again,[{id:'2:0',by:'bob',part:true}]);
A.equal(C.roomWeb([a,b,m('3','cy',3,'C','B')],'R').paths.length,2,'The other way is a different route');A.equal(C.roomWeb([a,b,m('3','cy',3,'A','B','D')],'R').paths.length,2,'One new step is enough');
r=C.roomWeb([a,b,{id:'4',by:'ann',name:'ann',color:0,at:4,type:'remove',ids:['1:0']}],'R');A.equal(r.paths.length,1,'Kept once the path that had it is gone');A.equal(r.paths[0].by,'bob');
const file={format:'orions-belt-web',version:1,name:'F',songs:['A','B','C'].map(t=>({id:t,...s(t)})),paths:[['A','B','C'],['A','B','C'],['B','C'],['C','A']].map((songs,i)=>({name:'Path '+(i+1),songs}))},w=C.importText(JSON.stringify(file))[0];
A.deepEqual(w.paths.map(p=>p.name),['Path 1','Path 4']);A.equal(w.nextPath,5);
const x=C.newWeb('x'),y=C.newWeb('y');for(const t of['A','B','C'])C.append(x,s(t));C.push(x);for(const t of['B','C'])C.append(y,s(t));C.push(y);A.equal(C.combine([x,y],'z').paths.length,1);
const l=C.newWeb('l');for(const t of['A','B','A','B'])C.append(l,s(t));A.deepEqual(C.draftSteps(l),[false,true,true,false]);console.log('duplicate routes ok');}
