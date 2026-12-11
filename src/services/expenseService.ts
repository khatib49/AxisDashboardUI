import api, { get, post, put, del } from "./api";

export type ExpenseCreateDto = {
  categoryId: number;
  amount: number;
  paymentMethod?: string | null;
  comment?: string | null;
  fromDate: string;
  toDate: string;
};

export type ExpenseUpdateDto = {
  amount: number;
  paymentMethod?: string | null;
  comment?: string | null;
  fromDate: string;
  toDate: string;
  categoryId: number;
};

export type ExpenseDto = {
  id: number;
  categoryId: number;
  categoryName: string;
  amount: number;
  paymentMethod?: string | null;
  comment?: string | null;
  fromDate: string;
  toDate: string;
  createdBy?: number | null;
  createdOn: string;
};

export type ExpenseFilter = {
  from?: string | null;
  to?: string | null;
  categoryId?: number | null;
  page?: number;
  pageSize?: number;
};

export type PagedExpensesResult = {
  page: number;
  pageSize: number;
  totalCount: number;
  totalAmount: number;
  /** Filtered entries that are NOT owner drawings. */
  totalAmountAll: number;
  items: ExpenseDto[];
  /** Filtered entries whose category maps to an Equity account (owner drawings). */
  totalOwnerDrawingsAll?: number;
};

export type ExpenseCategoryCreateDto = {
  name: string;
  description?: string | null;
  accountId?: number | null;
  isCapital: boolean;        // NEW
};

export type ExpenseCategoryDto = {
  id: number;
  name: string;
  description?: string | null;
  accountId?: number | null;
  accountNumber?: string | null;
  accountName?: string | null;
  isCapital: boolean;        // NEW
};

export type ExpenseCategoryUpdateDto = {
  name: string;
  description?: string | null;
  accountId?: number | null;
  isCapital: boolean;        // NEW
};

export type AccountDto = {
  id: number;
  accountNumber: string;
  accountName: string;
  accountTypeId?: number;
  accountTypeName?: string;
};

// Legacy: only 5xxx accounts. Kept for any old callers; new code should use
// getPostableAccounts() so a category can be mapped to Equity / Revenue too.
export async function getExpenseAccounts(): Promise<AccountDto[]> {
  return await get<AccountDto[]>("/accounts/postable");
}

// Returns all active accounts that allow manual posting, with their AccountType.
// Used by the Expense Categories form so e.g. "Omar cash out" can map to a 3xxx
// Equity account and "Toters income" to a 4xxx Revenue account.
export async function getPostableAccounts(): Promise<AccountDto[]> {
  return await get<AccountDto[]>("/accounts/postable");
}

export async function getExpenseById(id: number): Promise<ExpenseDto> {
  return await get<ExpenseDto>(`/expense/${id}`);
}

export async function queryExpenses(
  filter?: ExpenseFilter
): Promise<PagedExpensesResult> {
  const params = new URLSearchParams();
  if (filter?.from) params.append("from", filter.from);
  if (filter?.to) params.append("to", filter.to);
  if (filter?.categoryId) params.append("categoryId", String(filter.categoryId));
  if (filter?.page) params.append("page", String(filter.page));
  if (filter?.pageSize) params.append("pageSize", String(filter.pageSize));
  const queryString = params.toString();
  return await get<PagedExpensesResult>(
    `/expense${queryString ? `?${queryString}` : ""}`
  );
}

export async function createExpense(dto: ExpenseCreateDto): Promise<ExpenseDto> {
  return await post<ExpenseDto>("/expense", dto);
}

export async function updateExpense(
  id: number,
  dto: ExpenseUpdateDto
): Promise<ExpenseDto> {
  return await put<ExpenseDto>(`/expense/${id}`, dto);
}

export async function deleteExpense(id: number): Promise<void> {
  return await del<void>(`/expense/${id}`);
}

export async function getExpenseCategories(): Promise<ExpenseCategoryDto[]> {
  return await get<ExpenseCategoryDto[]>("/expensecategory");
}

export async function createExpenseCategory(
  dto: ExpenseCategoryCreateDto
): Promise<ExpenseCategoryDto> {
  return await post<ExpenseCategoryDto>("/expensecategory", dto);
}

export async function updateExpenseCategory(
  id: number,
  dto: ExpenseCategoryUpdateDto
): Promise<ExpenseCategoryDto> {
  return await put<ExpenseCategoryDto>(`/expensecategory/${id}`, dto);
}

export async function deleteExpenseCategory(id: number): Promise<void> {
  return await del<void>(`/expensecategory/${id}`);
}

export type BackfillResult = {
  total: number;
  success: number;
  failed: number;
  errors: string[];
};

// Synchronously rebuild all journal entries for this category. Returns the
// result so the UI can show exactly how many entries were created/repointed
// or whether the category had no expenses at all.
export async function rebuildExpenseCategory(id: number): Promise<BackfillResult> {
  return await post<BackfillResult>(`/expensecategory/${id}/rebuild`, {});
}
// ── Import from Excel ────────────────────────────────────────────────

export type ExpenseImportStatus = "ready" | "duplicate" | "error" | "imported" | "skipped";

export type ExpenseImportRow = {
  rowNumber: number;
  fromDate?: string | null;
  toDate?: string | null;
  categoryId?: number | null;
  categoryName?: string | null;
  amount?: number | null;
  paymentMethod?: string | null;
  comment?: string | null;
  status: ExpenseImportStatus;
  errors: string[];
  warnings: string[];
  expenseId?: number | null;
};

export type ExpenseImportResult = {
  committed: boolean;
  totalRows: number;
  readyRows: number;
  errorRows: number;
  duplicateRows: number;
  importedCount: number;
  readyAmount: number;
  message?: string | null;
  rows: ExpenseImportRow[];
};

// Large files take a while (each entry books its journal entries), so these
// calls get far more than the default 20s.
const IMPORT_TIMEOUT = 10 * 60 * 1000;

export async function downloadExpenseImportTemplate(): Promise<Blob> {
  return (await api.get<Blob>("/expense/import/template", { responseType: "blob" })).data;
}

function importForm(file: File, extra?: Record<string, string>) {
  const form = new FormData();
  form.append("file", file);
  Object.entries(extra ?? {}).forEach(([k, v]) => form.append(k, v));
  return form;
}

/** Reads and checks the file. Saves nothing. */
export async function previewExpenseImport(file: File): Promise<ExpenseImportResult> {
  const res = await api.post<ExpenseImportResult>("/expense/import/preview", importForm(file), {
    headers: { "Content-Type": "multipart/form-data" },
    timeout: IMPORT_TIMEOUT,
  });
  return res.data;
}

/** Imports every row, or none if any row has an error. */
export async function commitExpenseImport(file: File, skipDuplicates: boolean): Promise<ExpenseImportResult> {
  const res = await api.post<ExpenseImportResult>("/expense/import", importForm(file, { skipDuplicates: String(skipDuplicates) }), {
    headers: { "Content-Type": "multipart/form-data" },
    timeout: IMPORT_TIMEOUT,
  });
  return res.data;
}
