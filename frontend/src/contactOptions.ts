export type ContactOptionKind='status'|'origin'|'relationship'|'category';
export interface ContactOption {id:string;kind:ContactOptionKind;name:string;systemCode:string|null;isDefault:boolean;active:boolean;sortOrder:number;used?:boolean}
export type ContactOptionLists=Record<ContactOptionKind,ContactOption[]>;
export interface ContactOptionData {items:ContactOptionLists;defaults:{status:string;relationship:string;category:string}}
export function optionChoices(items:ContactOption[],current=''){return items.filter(x=>x.active||x.name===current)}
