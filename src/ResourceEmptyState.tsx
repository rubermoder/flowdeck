import {FolderSearch} from 'lucide-react';
import type {ReactNode} from 'react';
import './resource-empty-state.css';

export default function ResourceEmptyState({title, description, children}: {
  title: string;
  description?: string;
  children?: ReactNode;
}) {
  return <section className="resource-empty">
    <FolderSearch size={42} strokeWidth={1.3} aria-hidden="true"/>
    <h2>{title}</h2>
    {description && <p>{description}</p>}
    {children && <div className="resource-empty-actions">{children}</div>}
  </section>;
}
