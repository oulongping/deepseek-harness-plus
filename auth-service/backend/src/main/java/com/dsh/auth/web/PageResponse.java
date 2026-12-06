package com.dsh.auth.web;

import java.util.List;
import java.util.function.Function;
import org.springframework.data.domain.Page;

/**
 * One page of administrative results.
 *
 * @param items page entries
 * @param total total matching entries
 * @param page zero-based page index
 * @param size page size
 * @param <T> entry type
 */
public record PageResponse<T>(List<T> items, long total, int page, int size) {

  /**
   * Maps a Spring Data page to a response page.
   *
   * @param source persisted page
   * @param mapper entry mapper
   * @param <S> persisted type
   * @param <T> response type
   * @return mapped page
   */
  public static <S, T> PageResponse<T> from(Page<S> source, Function<S, T> mapper) {
    return new PageResponse<>(
        source.getContent().stream().map(mapper).toList(),
        source.getTotalElements(),
        source.getNumber(),
        source.getSize());
  }
}
