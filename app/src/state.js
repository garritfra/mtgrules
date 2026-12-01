/* Transient UI state shared by the search box, the router and the renderer. */
export const ui = {
  typing: false,          // a render triggered by typing in the search field: never touch the field
  searchTyped: false,     // the current search came from the search field: never auto-jump to a single result
  sel: -1,                // keyboard selection in a result list
};
