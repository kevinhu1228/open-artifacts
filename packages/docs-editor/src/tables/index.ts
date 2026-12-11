/**
 * Tables: the handle that drags a whole table, the one at its corner that resizes it, the bars that add a last row or
 * column, the row and column grips, the cell menu (right-click or the Menu key), the cell-selection bar, cell colours,
 * and the scrollbar held at the foot of the window for a wide, tall table.
 */
import { fillSlot } from '../app/slots.ts';
import { addEditorExtension } from '../editor/DocEditor.tsx';
import { CellBar } from './CellBar.tsx';
import { CellContextMenu } from './CellContextMenu.tsx';
import { DockedScrollbar } from './DockedScrollbar.tsx';
import { TableAppend } from './TableAppend.tsx';
import { TableGrips } from './TableGrips.tsx';
import { TableTip } from './TableTip.tsx';
import { TableHandle, tableDropPlugin } from './TableHandle.tsx';
import { TableResize } from './TableResize.tsx';
import { tablePlugins } from './plugin.ts';
import './tables.css';
import { CustomFillPanel } from './CustomFill.tsx';

addEditorExtension({ plugins: tablePlugins });
addEditorExtension({ plugins: () => [tableDropPlugin()] });
fillSlot('layer', 'table-handle', TableHandle, 5);
fillSlot('layer', 'table-grips', TableGrips, 20);
fillSlot('layer', 'table-resize', TableResize, 20);
fillSlot('layer', 'table-append', TableAppend, 20);
fillSlot('layer', 'table-cell-bar', CellBar, 21);
fillSlot('layer', 'table-context-menu', CellContextMenu, 22);
fillSlot('overlay', 'table-tip', TableTip, 40);
fillSlot('overlay', 'custom-fill', CustomFillPanel, 41);
fillSlot('float', 'table-dock', DockedScrollbar, 10);
