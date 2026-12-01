package com.google.android.gms.tasks;

/** Compile-time stand-in (foss-stubs/README.md). */
public abstract class Task<TResult> {
  public abstract boolean isSuccessful();

  public abstract TResult getResult();

  public abstract Exception getException();

  public abstract Task<TResult> addOnCompleteListener(OnCompleteListener<TResult> listener);
}
