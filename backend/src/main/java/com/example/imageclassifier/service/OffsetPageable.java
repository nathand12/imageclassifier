package com.example.imageclassifier.service;

import java.util.Optional;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;

/**
 * "Skip this many rows, then take this many." Spring's PageRequest can only start at a
 * multiple of the page size; our cursor is a plain row offset, so we need this.
 */
public record OffsetPageable(long offset, int limit) implements Pageable {

    @Override public int getPageNumber() { return (int) (offset / limit); }
    @Override public int getPageSize() { return limit; }
    @Override public long getOffset() { return offset; }
    @Override public Sort getSort() { return Sort.unsorted(); }
    @Override public Pageable next() { return new OffsetPageable(offset + limit, limit); }
    @Override public Pageable previousOrFirst() { return new OffsetPageable(Math.max(0, offset - limit), limit); }
    @Override public Pageable first() { return new OffsetPageable(0, limit); }
    @Override public Pageable withPage(int pageNumber) { return new OffsetPageable((long) pageNumber * limit, limit); }
    @Override public boolean hasPrevious() { return offset > 0; }
    @Override public Optional<Pageable> toOptional() { return Optional.of(this); }
}
