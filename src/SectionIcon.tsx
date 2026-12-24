import type {LucideIcon} from 'lucide-react';
import './section-icon.css';

/** Decorative section marker, separate from app identities and action controls. */
export default function SectionIcon({icon:Icon,tone='blue'}:{icon:LucideIcon;tone?:'blue'|'purple'|'green'|'orange'}){
 return <span className={`section-icon site-icon site-tone-${tone}`} aria-hidden="true"><Icon size={22} strokeWidth={1.8}/></span>;
}
