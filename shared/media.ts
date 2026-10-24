import narration from './narration.json' with { type: 'json' };
export const CLIPS:Record<string,{title:string;art:string;text:string;seconds:number}>=narration;
export const INTRO_CLIPS=['intro-0','intro-1','intro-2','brief-0','brief-1','brief-2','brief-3'];
