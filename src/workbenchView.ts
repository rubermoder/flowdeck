import type {AccountSettings} from './workbenchPreferences';
import type {WorkbenchTool} from './WorkbenchToolActions';

export type WorkbenchCatalog={integrations?:{docker?:boolean;hdIcons?:boolean;lan?:boolean};openTodoApp?:boolean;taskService?:boolean;devices?:Record<string,string>;preferences?:AccountSettings;tools:WorkbenchTool[];groups?:string[];canManage:boolean};
export type WorkbenchView={
  accountId:string;
  group?:string;
  grant?:{preferencesToken:string;preferencesOwner:string;at:number};
  catalog?:WorkbenchCatalog;
  videoPosters:Map<string,string>;
};

let current:WorkbenchView|undefined;

export function workbenchView(accountId:string){
  if(current?.accountId!==accountId)current={accountId,videoPosters:new Map()};
  return current;
}

export function clearWorkbenchView(){
  if(current){
    current.videoPosters.clear();
    delete current.catalog;delete current.grant;
  }
  current=undefined;
}
