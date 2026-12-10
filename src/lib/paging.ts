/** Messages fetched per page in chats and team channels. */
export const MESSAGE_PAGE_SIZE = 100;

/** A full page means there may be older messages still to load. */
export const hasMorePages = (rowsInPage: number) => rowsInPage >= MESSAGE_PAGE_SIZE;
