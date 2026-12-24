// Fake MusicKit that behaves like an iPhone: slow to load a song, ignores the start time,
// blocks the first play() of each song (no tap), and starts from the top.
window.__rate=8;(function(){const M=window.__mk||{slowQueue:2500,block:0,playDelay:900};let lastTap=-1e9;document.addEventListener('click',e=>{if(e.isTrusted)lastTap=performance.now()},true);let base=0,playing=false,since=0,authorized=false,state=0,blocks=0;
const now=()=>playing?base+(performance.now()-since)/1000*window.__rate:base;window.__setRate=r=>{base=now();since=performance.now();window.__rate=r};const ls={};const fire=n=>(ls[n]||[]).forEach(f=>f());
window.__log=[];const log=s=>window.__log.push(Math.round(performance.now())+' '+s);
const inst={get isAuthorized(){return authorized},storefrontId:'us',volume:1,get isPlaying(){return playing},get playbackState(){return state},get currentPlaybackTime(){return now()},
authorize(){authorized=true;window.__authorized=(window.__authorized||0)+1;return Promise.resolve('tok')},
setQueue(o){log('setQueue '+o.song+' startTime='+o.startTime);window.__loaded={videoId:o.song,startTime:o.startTime};(window.__queues=window.__queues||[]).push(o.song);playing=false;base=0;state=1;blocks=M.block;window.__queued=false;return new Promise(r=>setTimeout(()=>{state=3;window.__queued=true;log('queued');r()},M.slowQueue))},
play(){window.__plays=(window.__plays||0)+1;log('play() state='+state+' blocks='+blocks);
  if(!window.__queued){log('play while queue loading: ignored');return Promise.reject(new Error('not ready'))}
  if(blocks>0||performance.now()-lastTap>1000){if(blocks>0)blocks--;state=3;log('BLOCKED (no tap within 1s)');return Promise.reject(new DOMException('blocked','NotAllowedError'))}
  if(state===1&&window.__starting){window.__restarts=(window.__restarts||0)+1;log('RESTART from top');base=0}
  state=1;window.__starting=true;return new Promise(r=>setTimeout(()=>{window.__starting=false;base=base||0;since=performance.now();playing=true;state=2;log('playing at '+base.toFixed(1));fire('playbackStateDidChange');r()},M.playDelay))},
pause(){base=now();playing=false;state=3;fire('playbackStateDidChange')},
seekToTime(s){log('seek '+s.toFixed(1));base=s;since=performance.now();window.__lastSeek=s;return Promise.resolve()},
addEventListener(n,f){(ls[n]=ls[n]||[]).push(f)}};
window.MusicKit={PlaybackStates:{none:0,loading:1,playing:2,paused:3,stopped:4,ended:5,seeking:6,waiting:8,stalled:9,completed:10},configure(){return Promise.resolve(inst)},getInstance(){return inst}};setTimeout(()=>document.dispatchEvent(new Event('musickitloaded')),20);})();
