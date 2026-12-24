export function noticeActionTone(label:string):'warning'|'danger'|'primary'{
 const text=label.trim();
 if(/^(撤销|取消|重置|恢复默认|恢复出厂|还原|恢复)|^(undo|cancel|reset|restore|revert)\b/i.test(text))return 'warning';
 if(/^(确认|确定|立即|永久|彻底)?(删除|清空|移除|抹除|销毁)|^(delete|clear|remove|erase|purge)\b/i.test(text))return 'danger';
 return 'primary';
}
