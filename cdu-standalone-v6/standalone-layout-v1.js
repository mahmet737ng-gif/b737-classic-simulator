(() => {
 'use strict';
 const panorama=document.getElementById('standalone-panorama');
 const cdu=document.getElementById('cdu-stage');
 if(!panorama||!cdu)return;
 // On a narrow viewport, leave the instruments full-sized and open on CDU.
 // Do this only once so resize/rotation never interrupts the user's pan.
 if(panorama.scrollWidth>panorama.clientWidth){
  const outer=panorama.getBoundingClientRect();
  const panel=cdu.parentElement.getBoundingClientRect();
  panorama.scrollLeft+=panel.left+panel.width/2-outer.left-outer.width/2;
 }
})();
