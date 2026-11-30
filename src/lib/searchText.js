// Search should not require the operator to type Portuguese accents exactly.
export const searchText = (value) => String(value ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt-BR");
export const includesSearch = (query, ...values) => {
    const q = searchText(query).trim();
    return !q || values.some((value) => searchText(value).includes(q));
};
