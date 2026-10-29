// Deliberately illustrative practice imagery, never presented as a real site.
export function landscape(turbine, index=0) {
  const radius = Math.max(90, Math.min(165, turbine.rotorDiameterM*1.15));
  const tower = (x,y,h,r,opacity=1,angle=0) => `<g opacity="${opacity}"><path d="M${x-4} ${y} L${x-11} ${y+h} L${x+11} ${y+h} L${x+4} ${y}Z" fill="url(#tower)"/><g transform="translate(${x} ${y}) rotate(${angle})" fill="#f4f5e9" stroke="#ccd7ce" stroke-width="1"><rect x="-13" y="-6" width="35" height="13" rx="4"/>${[0,120,240].map(a=>`<path transform="rotate(${a})" d="M-4 0 L-6 -${r*.3} L-1 -${r} Q3 -${r+4} 4 -${r-2} L8 -${r*.25} L5 3Z"/>`).join('')}<circle r="8" fill="#e9ede3"/></g></g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Illustrated Danish countryside with wind turbines; not a real photograph">
  <defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="#a6c4cd"/><stop offset=".65" stop-color="#d7dfd5"/><stop offset="1" stop-color="#ebe9cb"/></linearGradient><linearGradient id="field" x2="0" y2="1"><stop stop-color="#a6ac6c"/><stop offset="1" stop-color="#5c7753"/></linearGradient><linearGradient id="gold" x2=".4" y2="1"><stop stop-color="#c0b37b"/><stop offset="1" stop-color="#a39d61"/></linearGradient><linearGradient id="tower" x2="1" y2="0"><stop stop-color="#cbd6ce"/><stop offset=".4" stop-color="#f7f7e9"/><stop offset="1" stop-color="#b6c5bd"/></linearGradient><radialGradient id="sun"><stop stop-color="#ffffdf" stop-opacity=".8"/><stop offset="1" stop-color="#ffffdf" stop-opacity="0"/></radialGradient><filter id="blur"><feGaussianBlur stdDeviation="15"/></filter></defs>
  <rect width="1600" height="1000" fill="url(#sky)"/><ellipse cx="1250" cy="240" rx="360" ry="310" fill="url(#sun)"/>
  <g fill="#f2f2e3" opacity=".42" filter="url(#blur)"><ellipse cx="300" cy="210" rx="260" ry="28"/><ellipse cx="900" cy="135" rx="280" ry="24"/><ellipse cx="1400" cy="360" rx="270" ry="32"/><ellipse cx="410" cy="390" rx="320" ry="17"/></g>
  <path d="M0 585 Q230 548 450 579 T850 567 T1250 578 T1600 560V1000H0Z" fill="#9caa8b"/><path d="M0 610 Q300 580 630 609 T1200 599 T1600 605V1000H0Z" fill="url(#field)"/>
  <path d="M0 620 570 616 1100 1000H0Z" fill="url(#gold)"/><path d="M1600 632 1050 612 700 1000H1600Z" fill="#89955a"/><path d="M780 618 803 618 580 1000 470 1000Z" fill="#c6c3a7"/>
  <g fill="none" stroke="#d1c38e" opacity=".28" stroke-width="2">${Array.from({length:15},(_,i)=>`<path d="M${i*120-800} 1000 ${620+i*7} 620"/>`).join('')}</g>
  <g fill="#60765b" opacity=".6">${Array.from({length:55},(_,i)=>`<ellipse cx="${i*32}" cy="${598+Math.sin(i*3.4)*5}" rx="${14+(i%5)*3}" ry="${7+(i%4)*3}"/>`).join('')}</g>
  <path d="M0 762 Q400 700 783 739 T1600 780" fill="none" stroke="#566c4c" stroke-width="8"/><path d="M1120 1000 1480 640" fill="none" stroke="#b8ad78" stroke-width="5"/>
  <g opacity=".6"><path d="M1200 592v-19h35v19" fill="#e4ddc3"/><path d="m1194 574 23-15 25 15" fill="#7d7966"/><path d="M1260 591v-12h45v12" fill="#d9d2b4"/><path d="m1256 579 26-10 27 10" fill="#746e58"/></g>
  ${tower(225,510,85,48,.5,32)}${tower(428,485,112,61,.65,8)}${tower(1120,493,103,57,.6,65)}${tower(1410,530,63,35,.4,17)}${tower(790,363,255,radius,1,index*23-15)}
  <path d="M0 910 Q350 855 700 940 T1600 880V1000H0Z" fill="#3e6046" opacity=".6"/><g stroke="#637d51" stroke-width="3" opacity=".7">${Array.from({length:70},(_,i)=>`<path d="m${i*24} 1000 -${8+i%8} -${12+i%19}"/>`).join('')}</g>
  </svg>`;
}
