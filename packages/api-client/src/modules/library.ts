import type {
  AddLibraryVersionInput,
  CreateLibraryDocumentInput,
  LibraryAccess,
  LibraryCategory,
  LibraryDocument,
  LibraryListQuery,
  LibraryPage,
  UpdateLibraryCategoryBody,
  UpdateLibraryDocumentBody,
} from "@big-brain/types";
import type { Http } from "../http";

/** Document Hub library (docs/07-api/README.md, "Library"). */
export interface LibraryApi {
  /** What the signed-in person may do; drives the "Library" nav entry. */
  access(): Promise<LibraryAccess>;
  /** 50 per page, newest change first. Members get only documents they may see. */
  list(query?: LibraryListQuery): Promise<LibraryPage>;
  /** One document with versions and history. Opening a confidential one is audited. */
  get(id: string): Promise<LibraryDocument>;
  /** Uploads the file (ownerModule "library"), then creates the document. Admin and Superadmin. */
  create(input: CreateLibraryDocumentInput): Promise<LibraryDocument>;
  update(id: string, input: UpdateLibraryDocumentBody): Promise<LibraryDocument>;
  /** Uploads the file, then adds it as the next version. */
  addVersion(id: string, input: AddLibraryVersionInput): Promise<LibraryDocument>;
  archive(id: string): Promise<LibraryDocument>;
  restore(id: string): Promise<LibraryDocument>;
  /** A short-lived link to one version's file. Viewing a confidential document is audited. */
  fileUrl(id: string, versionId: string): Promise<string>;
  /** All categories, retired ones included, by position. */
  categories(): Promise<LibraryCategory[]>;
  createCategory(name: string): Promise<LibraryCategory>;
  updateCategory(id: string, input: UpdateLibraryCategoryBody): Promise<LibraryCategory>;
}

const todo = (): never => {
  throw new Error("Library client not implemented yet");
};

export function httpLibraryApi(_http: Http): LibraryApi {
  return { access: todo, list: todo, get: todo, create: todo, update: todo, addVersion: todo, archive: todo, restore: todo, fileUrl: todo, categories: todo, createCategory: todo, updateCategory: todo };
}

export function mockLibraryApi(): LibraryApi {
  return httpLibraryApi(undefined as never);
}
