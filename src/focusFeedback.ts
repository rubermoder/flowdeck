/** Programmatic focus preserves navigation and accessibility without implying a touch selection. */
export function installFocusFeedback(win:Window){
 const root=win.document.documentElement;
 const pointer=()=>{root.dataset.focusInput='pointer';};
 const keyboard=(event:KeyboardEvent)=>{if(event.key==='Tab'||(!((event.target as HTMLElement)?.matches?.('input,textarea,[contenteditable=true]'))&&['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Enter',' '].includes(event.key)))root.dataset.focusInput='keyboard';};
 win.document.addEventListener('pointerdown',pointer,true);
 win.document.addEventListener('keydown',keyboard,true);
 return()=>{win.document.removeEventListener('pointerdown',pointer,true);win.document.removeEventListener('keydown',keyboard,true);delete root.dataset.focusInput;};
}
