const markup=new WeakMap<HTMLElement,string>();
export function text(selector:string,value:string){const element=document.querySelector<HTMLElement>(selector);if(element&&element.textContent!==value)element.textContent=value;}
export function html(selector:string,value:string){const element=document.querySelector<HTMLElement>(selector);if(element&&markup.get(element)!==value){element.innerHTML=value;markup.set(element,value);}}
export function width(element:HTMLElement|null,value:number){if(!element)return;const next=`${Math.round(value*10)/10}%`;if(element.style.width!==next)element.style.width=next;}
