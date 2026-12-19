"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { backend } from "@/lib/backend/client";
import { createProduct, deleteProduct, listProducts, updateProduct, type Product, type ProductInput } from "@/lib/db/queries";
import styles from "../ui.module.css";

function message(problem: unknown): string {
  return problem instanceof Error ? problem.message : "Something went wrong. Try again.";
}

export function ProductsPanel() {
  const [products, setProducts] = useState<Product[] | null>(null);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<number | null>(null);

  const reload = useCallback(() => listProducts(backend()).then(setProducts, (p: unknown) => setError(message(p))), []);

  useEffect(() => {
    reload();
  }, [reload]);

  async function run(action: () => Promise<unknown>) {
    setError("");
    try {
      await action();
      await reload();
      return true;
    } catch (problem) {
      setError(message(problem));
      return false;
    }
  }

  async function remove(product: Product) {
    if (!window.confirm(`Delete ${product.name}? This also deletes its shipped versions, saved scans and decisions.`)) return;
    await run(() => deleteProduct(backend(), product.id));
  }

  return (
    <>
      <section aria-labelledby="add-heading">
        <h2 id="add-heading">Add a product</h2>
        <ProductForm submitLabel="Add product" onSubmit={(input) => run(() => createProduct(backend(), input))} />
      </section>

      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}

      <section aria-labelledby="list-heading">
        <h2 id="list-heading">Your products</h2>
        {products === null ? (
          <p role="status">Loading products...</p>
        ) : products.length === 0 ? (
          <p className={styles.empty}>No products yet. Add your first one above.</p>
        ) : (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">Product</th>
                  <th scope="col">Category</th>
                  <th scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {products.map((p) =>
                  editing === p.id ? (
                    <tr key={p.id}>
                      <td colSpan={3}>
                        <ProductForm
                          initial={p}
                          submitLabel="Save"
                          onCancel={() => setEditing(null)}
                          onSubmit={async (input) => {
                            const ok = await run(() => updateProduct(backend(), p.id, input));
                            if (ok) setEditing(null);
                            return ok;
                          }}
                        />
                      </td>
                    </tr>
                  ) : (
                    <tr key={p.id}>
                      <th scope="row">
                        <Link href={`/product?id=${p.id}`}>{p.name}</Link>
                      </th>
                      <td>{p.category ?? "-"}</td>
                      <td>
                        <div className={styles.actions}>
                          <button type="button" className={styles.link} onClick={() => setEditing(p.id)}>
                            Edit<span className="sr-only"> {p.name}</span>
                          </button>
                          <button type="button" className={styles.link} onClick={() => remove(p)}>
                            Delete<span className="sr-only"> {p.name}</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ),
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

export function ProductForm(props: {
  initial?: ProductInput;
  submitLabel: string;
  onSubmit: (input: ProductInput) => Promise<boolean>;
  onCancel?: () => void;
}) {
  const [name, setName] = useState(props.initial?.name ?? "");
  const [category, setCategory] = useState(props.initial?.category ?? "");
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    const ok = await props.onSubmit({ name: name.trim(), category: category.trim() || null });
    setBusy(false);
    if (ok && !props.initial) {
      setName("");
      setCategory("");
    }
  }

  return (
    <form className={styles.form} onSubmit={submit}>
      <div className={styles.field}>
        <label htmlFor={`name-${props.submitLabel}`}>Name</label>
        <input id={`name-${props.submitLabel}`} required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <div className={styles.field}>
        <label htmlFor={`category-${props.submitLabel}`}>Category (optional)</label>
        <input id={`category-${props.submitLabel}`} maxLength={60} placeholder="router, camera..." value={category} onChange={(e) => setCategory(e.target.value)} />
      </div>
      <button type="submit" className={styles.button} disabled={busy}>
        {busy ? "Saving..." : props.submitLabel}
      </button>
      {props.onCancel && (
        <button type="button" className={styles.secondary} onClick={props.onCancel}>
          Cancel
        </button>
      )}
    </form>
  );
}
