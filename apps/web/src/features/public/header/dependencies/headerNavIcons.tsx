import React from 'react';
import { Award, Book, BookOpen, Building2, FileText, Gift, Grid, Home, LayoutGrid } from 'lucide-react';

/** Icon nodes shared by the desktop and mobile navigation menus. */
export const NavIcons: Record<string, React.ReactNode> = {
  home: <Home size={18} />,
  grid: <Grid size={18} />,
  'book-open': <BookOpen size={18} />,
  'file-text': <FileText size={18} />,
  book: <Book size={18} />,
  'layout-grid': <LayoutGrid size={18} />,
  gift: <Gift size={18} />,
  award: <Award size={18} />,
  building: <Building2 size={18} />,
};
