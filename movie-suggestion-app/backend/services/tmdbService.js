const axios = require('axios');
const config = require('../config');

class TMDBService {
  constructor() {
    this.baseURL = 'https://api.themoviedb.org/3';
    this.imageBaseURL = 'https://image.tmdb.org/t/p';
  }

  isConfigured() {
    return Boolean(config.tmdb.readAccessToken || config.tmdb.apiKey);
  }

  // Uses the v4 read access token when set, otherwise the v3 API key
  request(pathname, params = {}) {
    if (!this.isConfigured()) {
      const err = new Error('TMDB is not configured. Add TMDB_READ_ACCESS_TOKEN or TMDB_API_KEY to backend/.env');
      err.status = 503;
      throw err;
    }
    const headers = { accept: 'application/json' };
    const query = { ...params };
    if (config.tmdb.readAccessToken) headers.Authorization = `Bearer ${config.tmdb.readAccessToken}`;
    else query.api_key = config.tmdb.apiKey;
    return axios.get(`${this.baseURL}${pathname}`, { headers, params: query, timeout: 10000 });
  }

  // Search movies with autocomplete
  async searchMovies(query, language = 'en-US') {
    try {
      const response = await this.request('/search/movie', {
        query,
        include_adult: false,
        language,
        page: 1
      });

      return response.data.results.slice(0, 10).map(movie => ({
        tmdb_id: movie.id,
        title: movie.title,
        release_year: movie.release_date ? movie.release_date.substring(0, 4) : 'N/A',
        poster_path: movie.poster_path,
        poster_url: movie.poster_path
          ? `${this.imageBaseURL}/w185${movie.poster_path}`
          : null,
        vote_average: movie.vote_average,
        overview: movie.overview
      }));
    } catch (error) {
      if (error.status) throw error;
      console.error('TMDB search error:', error.message);
      throw new Error('Failed to search movies');
    }
  }

  // Get movie details by TMDB ID
  async getMovieDetails(tmdbId, language = 'en-US') {
    try {
      const response = await this.request(`/movie/${Number(tmdbId)}`, {
        language,
        append_to_response: 'credits,videos,keywords'
      });

      const movie = response.data;
      // TMDB leaves the summary empty when nobody has translated it yet
      if (!movie.overview && language !== 'en-US') {
        const en = await this.request(`/movie/${Number(tmdbId)}`, { language: 'en-US' }).catch(() => null);
        if (en) movie.overview = en.data.overview;
      }

      return {
        tmdb_id: movie.id,
        title: movie.title,
        release_year: movie.release_date ? movie.release_date.substring(0, 4) : 'N/A',
        release_date: movie.release_date,
        poster_path: movie.poster_path,
        poster_url: movie.poster_path
          ? `${this.imageBaseURL}/w500${movie.poster_path}`
          : null,
        backdrop_url: movie.backdrop_path
          ? `${this.imageBaseURL}/w1280${movie.backdrop_path}`
          : null,
        vote_average: movie.vote_average,
        vote_count: movie.vote_count,
        overview: movie.overview,
        runtime: movie.runtime,
        genres: movie.genres,
        tagline: movie.tagline,
        cast: movie.credits?.cast?.slice(0, 10).map(person => ({
          name: person.name,
          character: person.character,
          profile_path: person.profile_path
            ? `${this.imageBaseURL}/w185${person.profile_path}`
            : null
        })),
        crew: movie.credits?.crew?.filter(person =>
          person.job === 'Director' || person.job === 'Producer' || person.job === 'Writer'
        ).map(person => ({
          id: person.id,
          name: person.name,
          job: person.job,
          profile_path: person.profile_path
            ? `${this.imageBaseURL}/w185${person.profile_path}`
            : null
        })),
        trailer: movie.videos?.results?.find(video =>
          video.type === 'Trailer' && video.site === 'YouTube'
        )
      };
    } catch (error) {
      if (error.status) throw error;
      console.error('TMDB details error:', error.message);
      const err = new Error(error.response?.status === 404 ? 'Movie not found' : 'Failed to get movie details');
      err.status = error.response?.status === 404 ? 404 : 502;
      throw err;
    }
  }

  // Movies that fit a club theme: by genre, decade or director, most popular first
  async discover({ genreId, decade, directorId }, exclude = new Set(), language = 'en-US') {
    const params = { language, include_adult: false, sort_by: 'popularity.desc', 'vote_count.gte': 200, page: 1 };
    if (genreId) params.with_genres = String(genreId);
    if (decade) {
      params['primary_release_date.gte'] = `${decade}-01-01`;
      params['primary_release_date.lte'] = `${decade + 9}-12-31`;
    }
    if (directorId) {
      params.with_crew = String(directorId);
      params['vote_count.gte'] = 20;
    }
    try {
      const response = await this.request('/discover/movie', params);
      return response.data.results
        .filter(m => !exclude.has(m.id))
        .slice(0, 12)
        .map(movie => ({
          tmdb_id: movie.id,
          title: movie.title,
          release_year: movie.release_date ? movie.release_date.substring(0, 4) : 'N/A',
          poster_path: movie.poster_path,
          poster_url: movie.poster_path ? `${this.imageBaseURL}/w185${movie.poster_path}` : null,
          vote_average: movie.vote_average,
          overview: movie.overview,
        }));
    } catch (error) {
      if (error.status) throw error;
      console.error('TMDB discover error:', error.message);
      throw new Error('Failed to find movies for the theme');
    }
  }

  // Directors by name, for a director theme
  async searchDirectors(query) {
    try {
      const response = await this.request('/search/person', { query, include_adult: false, language: 'en-US', page: 1 });
      return response.data.results
        .filter(p => p.known_for_department === 'Directing')
        .slice(0, 8)
        .map(p => ({ id: p.id, name: p.name, known_for: (p.known_for || []).map(k => k.title).filter(Boolean).slice(0, 3) }));
    } catch (error) {
      if (error.status) throw error;
      console.error('TMDB person search error:', error.message);
      throw new Error('Failed to search directors');
    }
  }

  // The movie's YouTube trailer, or a YouTube search when TMDB lists none
  async getTrailer(tmdbId, title = '') {
    const search = q => ({ kind: 'search', url: `https://www.youtube.com/results?search_query=${encodeURIComponent(`${q} trailer`)}` });
    if (!this.isConfigured()) return title ? search(title) : null;
    try {
      const response = await this.request(`/movie/${Number(tmdbId)}/videos`, { language: 'en-US' });
      const videos = response.data.results || [];
      const pick = videos.find(v => v.site === 'YouTube' && v.type === 'Trailer' && v.official)
        || videos.find(v => v.site === 'YouTube' && v.type === 'Trailer')
        || videos.find(v => v.site === 'YouTube' && v.type === 'Teaser');
      if (pick && /^[A-Za-z0-9_-]{6,20}$/.test(pick.key)) return { kind: 'trailer', url: `https://www.youtube.com/watch?v=${pick.key}`, name: pick.name };
      return title ? search(title) : null;
    } catch (error) {
      return title ? search(title) : null;
    }
  }

  // Get watch providers by TMDB ID
  async getWatchProviders(tmdbId, region = 'US') {
    try {
      const response = await this.request(`/movie/${Number(tmdbId)}/watch/providers`);

      const providers = response.data.results[region];

      if (!providers) {
        return null;
      }

      return {
        link: providers.link,
        flatrate: providers.flatrate?.map(provider => ({
          name: provider.provider_name,
          logo_url: `${this.imageBaseURL}/w92${provider.logo_path}`
        })),
        rent: providers.rent?.map(provider => ({
          name: provider.provider_name,
          logo_url: `${this.imageBaseURL}/w92${provider.logo_path}`
        })),
        buy: providers.buy?.map(provider => ({
          name: provider.provider_name,
          logo_url: `${this.imageBaseURL}/w92${provider.logo_path}`
        }))
      };
    } catch (error) {
      console.error('TMDB watch providers error:', error.message);
      return null;
    }
  }

  // Validate movie exists
  async validateMovie(tmdbId) {
    try {
      await this.getMovieDetails(tmdbId);
      return true;
    } catch (error) {
      return false;
    }
  }
}

module.exports = new TMDBService();
