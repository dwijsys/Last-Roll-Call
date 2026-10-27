export function isTextInput(target:EventTarget|null):boolean {
 return target instanceof HTMLElement && Boolean(target.closest('input,textarea,select,[contenteditable]:not([contenteditable="false"])'));
}

export function keyboardMovement(keys:Record<string,{isDown:boolean}>){
 const down=(...names:string[])=>names.some(name=>keys[name]?.isDown);
 return {x:Number(down('D','RIGHT'))-Number(down('A','LEFT')),y:Number(down('S','DOWN'))-Number(down('W','UP'))};
}
