import {forwardRef} from 'react';
import {SearchField as ArcSearchField,type SearchFieldProps} from './components/arc/search-field/search-field';
/** Site search appearance and clearing are shared; callers own results and navigation. */
export default forwardRef<HTMLInputElement,SearchFieldProps>(function SearchField(props,ref){
 return <div className="arc-ui site-arc-search"><ArcSearchField {...props} ref={ref}/></div>;
});
