export type Cycle={anchor?:string;lunar?:boolean;step?:number;weekdays?:string;last?:boolean;until?:string;count?:number};
export function nextDay(date:string,rule:string,c?:Cycle):string|undefined;
export function lunarLabel(date:string):string;
export function advance<T>(task:T):T;
